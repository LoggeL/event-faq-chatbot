import { resolve } from "node:path";
import type { RuntimeConfig } from "./types.js";

type Environment = Record<string, string | undefined>;

function required(env: Environment, name: string): string {
  const value = env[name]?.trim();
  if (!value || /replace-at-deploy-time|example|changeme/i.test(value)) {
    throw new Error(`Missing required production setting: ${name}`);
  }
  return value;
}

function positiveInteger(env: Environment, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer`);
  }
  return parsed;
}

function httpUrl(value: string, name: string): string {
  const url = new URL(value);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`${name} must use http or https`);
  }
  return url.toString().replace(/\/$/, "");
}

export function parseRuntimeConfig(
  env: Environment = process.env,
  cwd = process.cwd(),
): RuntimeConfig {
  const openRouterKey = required(env, "OPENROUTER_API_KEY");
  if (!openRouterKey.startsWith("sk-or-")) {
    throw new Error("OPENROUTER_API_KEY must be an OpenRouter key");
  }

  const resendKey = required(env, "RESEND_API_KEY");
  if (!resendKey.startsWith("re_")) {
    throw new Error("RESEND_API_KEY must be a Resend key");
  }

  const reasoningEffort = env.OPENROUTER_REASONING_EFFORT?.trim() || "medium";
  if (reasoningEffort !== "medium" && reasoningEffort !== "high") {
    throw new Error("OPENROUTER_REASONING_EFFORT must be medium or high");
  }

  const allowedFrameAncestors = (
    env.ALLOWED_FRAME_ANCESTORS ??
    "https://theboomont.com https://www.theboomont.com https://snowdaydallas.com https://www.snowdaydallas.com https://*.logge.top"
  )
    .split(/\s+/)
    .filter(Boolean);

  return {
    nodeEnv: env.NODE_ENV ?? "production",
    host: env.HOST ?? "0.0.0.0",
    port: positiveInteger(env, "PORT", 3000),
    appRoot: resolve(env.APP_ROOT ?? cwd),
    publicBaseUrl: httpUrl(
      env.PUBLIC_BASE_URL ?? "https://chat.logge.top",
      "PUBLIC_BASE_URL",
    ),
    databasePath: resolve(env.DATABASE_PATH ?? resolve(cwd, "data/chatbot.sqlite")),
    trustProxyHops: positiveInteger(env, "TRUST_PROXY_HOPS", 1),
    allowedFrameAncestors,
    openRouter: {
      apiKey: openRouterKey,
      model: required(env, "OPENROUTER_MODEL"),
      reasoningEffort,
      baseUrl: httpUrl(
        env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1",
        "OPENROUTER_BASE_URL",
      ),
    },
    resend: {
      apiKey: resendKey,
      from: required(env, "RESEND_FROM"),
    },
    retentionDays: positiveInteger(env, "RETENTION_DAYS", 30),
    chatRateLimit: positiveInteger(env, "CHAT_RATE_LIMIT", 30),
    chatRateWindowSeconds: positiveInteger(env, "CHAT_RATE_WINDOW_SECONDS", 600),
    handoffRateLimit: positiveInteger(env, "HANDOFF_RATE_LIMIT", 3),
    handoffRateWindowSeconds: positiveInteger(
      env,
      "HANDOFF_RATE_WINDOW_SECONDS",
      3600,
    ),
    handoffRetryIntervalSeconds: positiveInteger(
      env,
      "HANDOFF_RETRY_INTERVAL_SECONDS",
      60,
    ),
    logLevel: env.LOG_LEVEL ?? "info",
  };
}
