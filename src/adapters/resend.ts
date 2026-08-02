interface ResendOptions {
  apiKey: string;
  from: string;
}

export interface EmailPayload {
  idempotencyKey: string;
  to: string;
  replyTo: string;
  subject: string;
  text: string;
  html: string;
}

interface ResendResponse {
  id?: string;
}

export class ResendClient {
  constructor(private readonly options: ResendOptions) {}

  async send(payload: EmailPayload): Promise<string> {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.options.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": payload.idempotencyKey,
      },
      body: JSON.stringify({
        from: this.options.from,
        to: [payload.to],
        reply_to: payload.replyTo,
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      throw new Error(`Resend request failed with status ${response.status}`);
    }
    const result = (await response.json()) as ResendResponse;
    if (!result.id) throw new Error("Resend returned no message id");
    return result.id;
  }
}
