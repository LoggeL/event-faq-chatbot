import type {
  EventBundle,
  Locale,
  StoredConversation,
} from "../types.js";
import { ChatDatabase } from "../database.js";
import { OpenRouterClient } from "../adapters/openrouter.js";
import { detectLocale } from "../utils/language.js";

export interface ChatResult {
  conversationId: string;
  answer: string;
  locale: Locale;
  offerHandoff: boolean;
  ticketUrl?: string;
}

const COPY = {
  en: {
    unknown:
      "I don’t have a confirmed answer for that. You can check the ticket page or contact event support.",
  },
  es: {
    unknown:
      "No tengo una respuesta confirmada. Puedes consultar la página de boletos o contactar con el equipo de soporte.",
  },
} as const;

export class ChatService {
  constructor(
    private readonly database: ChatDatabase,
    private readonly openRouter: OpenRouterClient,
  ) {}

  private conversation(
    eventId: string,
    conversationId: string | undefined,
    locale: Locale,
  ): StoredConversation {
    if (!conversationId) return this.database.createConversation(eventId, locale);
    const conversation = this.database.getConversation(conversationId);
    if (!conversation || conversation.eventId !== eventId) {
      throw new Error("Conversation not found for event");
    }
    return conversation;
  }

  async reply(input: {
    bundle: EventBundle;
    conversationId?: string;
    message: string;
    preferredLocale: Locale;
  }): Promise<ChatResult> {
    const locale = detectLocale(input.message, input.preferredLocale);
    const conversation = this.conversation(
      input.bundle.config.id,
      input.conversationId,
      locale,
    );
    this.database.touchConversation(conversation.id, locale);
    this.database.addMessage(conversation.id, "user", input.message);

    const transcript = this.database.listMessages(conversation.id);
    let answer: string = COPY[locale].unknown;
    let resolved = false;
    let offerHandoff = true;
    let linkToTickets = false;
    try {
      const grounded = await this.openRouter.answer(input.bundle, locale, transcript);
      answer = grounded.answer;
      resolved = grounded.resolved;
      offerHandoff = grounded.offerHandoff || !grounded.resolved;
      linkToTickets = grounded.linkToTickets;
    } catch {
      // Fail closed: provider errors never become guessed event answers.
    }
    this.database.addMessage(conversation.id, "assistant", answer);
    const result: ChatResult = {
      conversationId: conversation.id,
      answer,
      locale,
      offerHandoff,
    };
    if (linkToTickets || !resolved) {
      result.ticketUrl = input.bundle.dynamicData.ticketUrl ?? input.bundle.config.ticketUrl;
    }
    return result;
  }
}
