import type { EventBundle, Locale, StoredMessage, SupportRequest } from "../types.js";
import { ChatDatabase } from "../database.js";
import { OpenRouterClient } from "../adapters/openrouter.js";
import { ResendClient } from "../adapters/resend.js";
import { escapeHtml, safeErrorLabel } from "../utils/privacy.js";

const RETRY_DELAYS_SECONDS = [60, 300, 1_800, 7_200, 43_200] as const;

function parseTranscript(json: string): StoredMessage[] {
  const parsed = JSON.parse(json) as unknown;
  if (!Array.isArray(parsed)) throw new Error("Stored transcript is invalid");
  return parsed as StoredMessage[];
}

function transcriptText(messages: StoredMessage[]): string {
  return messages
    .map((message) => `${message.role === "user" ? "Visitor" : "Assistant"}: ${message.content}`)
    .join("\n\n");
}

function emailDocument(input: {
  eventName: string;
  visitorEmail: string;
  createdAt: string;
  summary: string;
  transcript: StoredMessage[];
}): { text: string; html: string } {
  const transcript = transcriptText(input.transcript);
  const text = [
    `Event: ${input.eventName}`,
    `Visitor email: ${input.visitorEmail}`,
    `Timestamp: ${input.createdAt}`,
    "",
    "Summary",
    input.summary,
    "",
    "Full transcript",
    transcript,
  ].join("\n");
  const htmlTranscript = input.transcript
    .map(
      (message) =>
        `<p><strong>${message.role === "user" ? "Visitor" : "Assistant"}:</strong> ${escapeHtml(message.content)}</p>`,
    )
    .join("");
  const html = [
    `<h2>${escapeHtml(input.eventName)} support request</h2>`,
    `<p><strong>Visitor email:</strong> ${escapeHtml(input.visitorEmail)}<br>`,
    `<strong>Timestamp:</strong> ${escapeHtml(input.createdAt)}</p>`,
    `<h3>Summary</h3><p>${escapeHtml(input.summary)}</p>`,
    `<h3>Full transcript</h3>${htmlTranscript}`,
  ].join("");
  return { text, html };
}

export class SupportService {
  private processing = false;

  constructor(
    private readonly database: ChatDatabase,
    private readonly bundles: Map<string, EventBundle>,
    private readonly openRouter: OpenRouterClient,
    private readonly resend: ResendClient,
  ) {}

  enqueue(input: {
    bundle: EventBundle;
    conversationId: string;
    visitorEmail: string;
  }): SupportRequest {
    const conversation = this.database.getConversation(input.conversationId);
    if (!conversation || conversation.eventId !== input.bundle.config.id) {
      throw new Error("Conversation not found for event");
    }
    const messages = this.database.listMessages(input.conversationId, 100);
    if (messages.length === 0) throw new Error("Conversation has no messages");
    return this.database.createSupportRequest({
      conversationId: input.conversationId,
      eventId: input.bundle.config.id,
      visitorEmail: input.visitorEmail,
      recipientEmail: input.bundle.config.supportEmail,
      transcriptJson: JSON.stringify(messages),
    });
  }

  async processDue(): Promise<void> {
    if (this.processing) return;
    this.processing = true;
    try {
      for (const request of this.database.listDueSupportRequests(new Date())) {
        await this.deliver(request);
      }
    } finally {
      this.processing = false;
    }
  }

  private async deliver(request: SupportRequest): Promise<void> {
    const attempt = request.attempts + 1;
    this.database.markSupportSending(request.id);
    try {
      const bundle = this.bundles.get(request.eventId);
      if (!bundle) throw new Error("Support request references an unknown event");
      const conversation = this.database.getConversation(request.conversationId);
      if (!conversation) throw new Error("Support request conversation no longer exists");
      const transcript = parseTranscript(request.transcriptJson);
      const locale: Locale = conversation.locale;
      const summary =
        request.summary ??
        (await this.openRouter.summarize(bundle.config.name, locale, transcript));
      if (!request.summary) this.database.updateSupportSummary(request.id, summary);
      const document = emailDocument({
        eventName: bundle.config.name,
        visitorEmail: request.visitorEmail,
        createdAt: request.createdAt,
        summary,
        transcript,
      });
      const providerId = await this.resend.send({
        idempotencyKey: `event-chat-handoff-${request.id}`,
        to: request.recipientEmail,
        replyTo: request.visitorEmail,
        subject: `[${bundle.config.name} Chat] Visitor support request`,
        text: document.text,
        html: document.html,
      });
      this.database.markSupportSent(request.id, providerId);
    } catch (error) {
      const delay = RETRY_DELAYS_SECONDS[Math.min(attempt - 1, RETRY_DELAYS_SECONDS.length - 1)]!;
      this.database.scheduleSupportRetry(
        request.id,
        attempt,
        new Date(Date.now() + delay * 1_000),
        safeErrorLabel(error),
      );
    }
  }
}
