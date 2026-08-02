import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from "fastify";
import type { EventBundle, RuntimeConfig } from "./types.js";
import { publicEventConfig } from "./config-loader.js";
import { ChatDatabase } from "./database.js";
import { ChatService } from "./services/chat.js";
import { SupportService } from "./services/support.js";
import { InMemoryRateLimiter } from "./utils/rate-limiter.js";
import { isValidEmail } from "./utils/privacy.js";
import { normalizeLocale } from "./utils/language.js";

interface AppDependencies {
  runtime: RuntimeConfig;
  bundles: Map<string, EventBundle>;
  database: ChatDatabase;
  chatService: ChatService;
  supportService: SupportService;
}

interface EventParams {
  eventId: string;
}

function eventFromRequest(
  bundles: Map<string, EventBundle>,
  request: FastifyRequest<{ Params: EventParams }>,
  reply: FastifyReply,
): EventBundle | null {
  const eventId = request.params.eventId;
  if (!/^[a-z0-9-]+$/.test(eventId)) {
    reply.code(404).send({ error: "Event not found" });
    return null;
  }
  const bundle = bundles.get(eventId);
  if (!bundle) {
    reply.code(404).send({ error: "Event not found" });
    return null;
  }
  return bundle;
}

function bodyRecord(body: unknown): Record<string, unknown> {
  return body && typeof body === "object" && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : {};
}

function applyRateLimit(
  limiter: InMemoryRateLimiter,
  key: string,
  reply: FastifyReply,
): boolean {
  const result = limiter.consume(key);
  if (result.allowed) return true;
  reply.header("Retry-After", String(result.retryAfterSeconds));
  reply.code(429).send({ error: "Too many requests. Please try again later." });
  return false;
}

function contentType(file: string): string {
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".svg")) return "image/svg+xml";
  if (file.endsWith(".png")) return "image/png";
  if (file.endsWith(".webp")) return "image/webp";
  return "application/octet-stream";
}

export function buildApp(dependencies: AppDependencies): FastifyInstance {
  const { runtime, bundles, database, chatService, supportService } = dependencies;
  const app = Fastify({
    trustProxy: runtime.trustProxyHops,
    bodyLimit: 24 * 1024,
    logger: {
      level: runtime.logLevel,
      redact: {
        paths: [
          "req.headers.authorization",
          "req.body.email",
          "req.body.message",
          "body.email",
          "body.message",
        ],
        censor: "[redacted]",
      },
      serializers: {
        req(request) {
          return { method: request.method, url: request.url, id: request.id };
        },
      },
    },
  });
  const chatLimiter = new InMemoryRateLimiter(
    runtime.chatRateLimit,
    runtime.chatRateWindowSeconds * 1_000,
  );
  const handoffLimiter = new InMemoryRateLimiter(
    runtime.handoffRateLimit,
    runtime.handoffRateWindowSeconds * 1_000,
  );
  const publicDirectory = resolve(runtime.appRoot, "public");
  const publicFiles = new Map(
    ["index.html", "demo.css", "embed.html", "embed.css", "embed.js", "widget.js"].map(
      (name) => [name, readFileSync(resolve(publicDirectory, name))] as const,
    ),
  );

  app.addHook("onSend", async (_request, reply, payload) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Referrer-Policy", "no-referrer");
    reply.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    reply.header("Cross-Origin-Resource-Policy", "cross-origin");
    return payload;
  });

  app.get("/health", async (_request, reply) => {
    reply.header("Cache-Control", "no-store");
    return {
      status: "ok",
      model: runtime.openRouter.model,
      events: [...bundles.keys()],
      uptimeSeconds: Math.round(process.uptime()),
    };
  });

  app.get("/", async (_request, reply) => {
    reply.header(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self'; img-src 'self' https: data:; frame-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
    );
    return reply.type("text/html; charset=utf-8").send(publicFiles.get("index.html"));
  });

  app.get("/demo.css", async (_request, reply) => {
    reply.header("Cache-Control", "public, max-age=3600");
    return reply.type("text/css; charset=utf-8").send(publicFiles.get("demo.css"));
  });

  app.get("/widget.js", async (_request, reply) => {
    reply.header("Cache-Control", "public, max-age=300");
    reply.header("Access-Control-Allow-Origin", "*");
    return reply
      .type("text/javascript; charset=utf-8")
      .send(publicFiles.get("widget.js"));
  });

  app.get<{ Params: EventParams }>("/embed/:eventId", async (request, reply) => {
    const bundle = eventFromRequest(bundles, request, reply);
    if (!bundle) return;
    const frameAncestors = ["'self'", ...runtime.allowedFrameAncestors].join(" ");
    reply.header(
      "Content-Security-Policy",
      [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self'",
        "img-src 'self' https: data:",
        "connect-src 'self'",
        "base-uri 'none'",
        "form-action 'self'",
        `frame-ancestors ${frameAncestors}`,
      ].join("; "),
    );
    reply.header("Cache-Control", "no-store");
    return reply.type("text/html; charset=utf-8").send(publicFiles.get("embed.html"));
  });

  for (const filename of ["embed.css", "embed.js"] as const) {
    app.get(`/${filename}`, async (_request, reply) => {
      reply.header("Cache-Control", "public, max-age=300");
      return reply.type(contentType(filename)).send(publicFiles.get(filename));
    });
  }

  app.get<{ Params: { filename: string } }>(
    "/assets/:filename",
    async (request, reply) => {
      const filename = basename(request.params.filename);
      if (!/^[a-zA-Z0-9._-]+$/.test(filename)) {
        return reply.code(404).send({ error: "Asset not found" });
      }
      try {
        const file = readFileSync(resolve(publicDirectory, "assets", filename));
        reply.header("Cache-Control", "public, max-age=86400");
        return reply.type(contentType(filename)).send(file);
      } catch {
        return reply.code(404).send({ error: "Asset not found" });
      }
    },
  );

  app.get<{ Params: EventParams }>(
    "/api/events/:eventId/config",
    async (request, reply) => {
      const bundle = eventFromRequest(bundles, request, reply);
      if (!bundle) return;
      reply.header("Cache-Control", "public, max-age=60");
      return publicEventConfig(bundle.config);
    },
  );

  app.post<{ Params: EventParams }>(
    "/api/events/:eventId/chat",
    async (request, reply) => {
      const bundle = eventFromRequest(bundles, request, reply);
      if (!bundle) return;
      if (!applyRateLimit(chatLimiter, `${request.ip}:${bundle.config.id}`, reply)) return;
      const body = bodyRecord(request.body);
      const message = typeof body.message === "string" ? body.message.trim() : "";
      if (message.length === 0 || message.length > 1_000) {
        return reply.code(400).send({ error: "Message must contain 1 to 1000 characters." });
      }
      const conversationId =
        typeof body.conversationId === "string" ? body.conversationId : undefined;
      if (
        conversationId &&
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          conversationId,
        )
      ) {
        return reply.code(400).send({ error: "Invalid conversation id." });
      }
      try {
        return await chatService.reply({
          bundle,
          ...(conversationId ? { conversationId } : {}),
          message,
          preferredLocale: normalizeLocale(body.locale),
        });
      } catch (error) {
        if (error instanceof Error && error.message === "Conversation not found for event") {
          return reply.code(404).send({ error: "Conversation not found." });
        }
        throw error;
      }
    },
  );

  app.post<{ Params: EventParams }>(
    "/api/events/:eventId/handoff",
    async (request, reply) => {
      const bundle = eventFromRequest(bundles, request, reply);
      if (!bundle) return;
      if (!applyRateLimit(handoffLimiter, `${request.ip}:${bundle.config.id}`, reply)) return;
      const body = bodyRecord(request.body);
      const conversationId =
        typeof body.conversationId === "string" ? body.conversationId : "";
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!conversationId || !isValidEmail(email) || body.consent !== true) {
        return reply.code(400).send({
          error: "A valid conversation, email address, and privacy consent are required.",
        });
      }
      try {
        const queued = supportService.enqueue({ bundle, conversationId, visitorEmail: email });
        await supportService.processDue();
        const current = database.getSupportByConversation(conversationId) ?? queued;
        reply.code(current.status === "sent" ? 200 : 202);
        return {
          status: current.status === "sent" ? "sent" : "queued",
          requestId: current.id,
        };
      } catch (error) {
        if (error instanceof Error && error.message.includes("Conversation")) {
          return reply.code(404).send({ error: "Conversation not found." });
        }
        throw error;
      }
    },
  );

  app.setNotFoundHandler(async (_request, reply) => {
    return reply.code(404).send({ error: "Not found" });
  });

  app.setErrorHandler(async (error, request, reply) => {
    request.log.error(
      { errorType: error instanceof Error ? error.name : "UnknownError" },
      "Request failed",
    );
    return reply.code(500).send({ error: "The service could not complete this request." });
  });

  return app;
}
