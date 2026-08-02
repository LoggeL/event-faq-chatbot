# Event FAQ Chatbot

A small, self-hosted FAQ chatbot for [The BooMont](https://theboomont.com/) and [SNOWDAY Dallas](https://www.snowdaydallas.com/). One Node.js service provides two event-scoped, bilingual chat experiences, an isolated iframe widget, and support handoff by email.

There is deliberately **no mock mode**. The application refuses to start without OpenRouter and Resend production configuration.

## What it does

- Sends the complete current event config, FAQ set, facts, and dynamic JSON data to GPT-5.6 Luna for flexible conversational answers.
- Responds in English or Spanish based on the browser language and conversation.
- Keeps the two events isolated at the config, prompt, API, conversation, and database levels.
- Tells the model never to invent prices, dates, hours, availability, or policies.
- Offers the official ticket page or human support when the supplied context is insufficient.
- Collects an email only after explicit consent, creates an LLM summary, and sends the summary plus transcript through Resend.
- Retries failed email delivery up to five times using a stable idempotency key.
- Deletes local conversations and support records after 30 days.
- Redacts email-like strings before any chat transcript is sent to OpenRouter and omits message bodies and email addresses from application logs.

## Stack

- Node.js 24 and TypeScript
- Fastify
- Node's built-in SQLite driver in WAL mode
- Vanilla HTML, CSS, and JavaScript
- OpenRouter Chat Completions API
- Resend Email API
- Docker / Docker Compose

## Local production run

Node 24 or later is required.

```bash
npm install
cp .env.example .env
# Fill every required provider and support setting in .env
npm run build
npm start
```

The server starts only when all of these are valid:

- `OPENROUTER_API_KEY`
- `OPENROUTER_MODEL` (the deployment uses `openai/gpt-5.6-luna`)
- `OPENROUTER_REASONING_EFFORT` (`medium` or `high`)
- `RESEND_API_KEY`
- `RESEND_FROM` on a verified Resend domain
- `BOOMONT_SUPPORT_EMAIL`
- `SNOWDAY_SUPPORT_EMAIL`

No secret belongs in Git. `.env` and local SQLite files are ignored.

## Docker Compose

```bash
cp .env.example .env
# Fill .env first
docker compose up --build -d
```

SQLite is stored in the named `chatbot-data` volume at `/data/chatbot.sqlite`.

## Dokploy deployment

1. Create an application from this repository using the included `Dockerfile` or `compose.yaml`.
2. Expose container port `3000` and attach the desired `*.logge.top` hostname with HTTPS.
3. Add a persistent volume at `/data`.
4. Add the required environment variables from `.env.example` in Dokploy's environment settings.
5. Set `PUBLIC_BASE_URL` to the final HTTPS origin.
6. Keep `TRUST_PROXY_HOPS=1` for the Dokploy reverse proxy.
7. Deploy and confirm `/health` returns `{"status":"ok"}`.

For the proposed `https://chat.logge.top` deployment, the default frame allowlist already includes both event sites and `https://*.logge.top`.

## Embed

Script embed:

```html
<script
  src="https://chat.logge.top/widget.js"
  data-event="boomont">
</script>
```

Change `data-event` to `snowday` for SNOWDAY Dallas. The script injects an iframe and resizes it between the launcher and open-chat states.

Direct iframe:

```html
<iframe
  src="https://chat.logge.top/embed/boomont"
  title="The BooMont support chat">
</iframe>
```

`ALLOWED_FRAME_ANCESTORS` controls the CSP `frame-ancestors` allowlist. Include production, `www`, and staging origins explicitly.

## Event content

```text
config/
  boomont.json
  snowday.json
knowledge/
  boomont.md
  snowday.md
dynamic/
  boomont.json
  snowday.json
```

The supplied content is a **draft demo seed** based on evergreen material from the public event sites. It intentionally leaves seasonal prices, hours, and availability unknown. An event owner must approve current season content before the widget is placed on a customer-facing production site.

All visitor-facing facts, policies, and FAQs are maintained as readable Markdown and passed to the model as one complete event reference. Restart the service after changes so the documents are revalidated and loaded.

## Dynamic data and a future ticket adapter

`src/adapters/dynamic-data.ts` defines the replaceable `DynamicDataAdapter`. The MVP uses `JsonDynamicDataAdapter`; a future TicketSpice or FareHarbor adapter can implement the same interface and return:

```ts
interface EventDynamicData {
  prices?: Array<{ name: string; price: number; currency: string }>;
  openingHours?: Array<{ date: string; opensAt: string; closesAt: string }>;
  availability?: {
    status: "available" | "limited" | "sold_out" | "unknown";
    updatedAt: string;
  };
  ticketUrl?: string;
}
```

No ticket provider is called by the MVP.

## API

```text
GET  /health
GET  /embed/:eventId
GET  /widget.js
GET  /api/events/:eventId/config
POST /api/events/:eventId/chat
POST /api/events/:eventId/handoff
```

Chat body:

```json
{
  "conversationId": "optional UUID returned by the previous message",
  "message": "Where should I park?",
  "locale": "en"
}
```

Handoff body:

```json
{
  "conversationId": "required UUID",
  "email": "visitor@example.com",
  "consent": true
}
```

## Privacy and operations

- OpenRouter requests set `provider.data_collection` to `deny` and exclude returned reasoning.
- Resend delivery uses the visitor address only as `Reply-To`.
- Local records are removed by a daily cleanup job after the configured retention period.
- The cleanup job cannot delete delivered mail from the support mailbox or alter provider-side retention.
- The rate limiter is intentionally in-memory because the MVP is a single application instance.
- Do not enable request-body logging at the proxy or application layer.

## Verification

```bash
npm run verify
docker build -t event-faq-chatbot .
```

The automated suite checks strict provider configuration, bilingual event isolation, public-config redaction, SQLite persistence behavior, retention cleanup, email redaction, and rate limiting. Provider behavior should additionally be exercised with live credentials before each launch.

Official logo locations used by the demo are documented in [ASSET_SOURCES.md](./ASSET_SOURCES.md). The factual pages used to prepare the draft knowledge files are documented in [CONTENT_SOURCES.md](./CONTENT_SOURCES.md).
