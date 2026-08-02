import "dotenv/config";
import { buildApp } from "./app.js";
import { OpenRouterClient } from "./adapters/openrouter.js";
import { ResendClient } from "./adapters/resend.js";
import { loadEventBundles } from "./config-loader.js";
import { ChatDatabase } from "./database.js";
import { parseRuntimeConfig } from "./env.js";
import { ChatService } from "./services/chat.js";
import { SupportService } from "./services/support.js";

async function start(): Promise<void> {
  const runtime = parseRuntimeConfig();
  const bundles = loadEventBundles(runtime.appRoot);
  const database = new ChatDatabase(runtime.databasePath);
  const openRouter = new OpenRouterClient({
    ...runtime.openRouter,
    publicBaseUrl: runtime.publicBaseUrl,
  });
  const resend = new ResendClient(runtime.resend);
  const chatService = new ChatService(database, openRouter);
  const supportService = new SupportService(database, bundles, openRouter, resend);
  const app = buildApp({ runtime, bundles, database, chatService, supportService });

  const retryTimer = setInterval(
    () => void supportService.processDue(),
    runtime.handoffRetryIntervalSeconds * 1_000,
  );
  retryTimer.unref();
  const cleanup = (): void => {
    const cutoff = new Date(Date.now() - runtime.retentionDays * 86_400_000);
    const deleted = database.deleteConversationsBefore(cutoff);
    if (deleted > 0) app.log.info({ deleted }, "Expired conversations deleted");
  };
  cleanup();
  const cleanupTimer = setInterval(cleanup, 86_400_000);
  cleanupTimer.unref();

  app.addHook("onClose", async () => {
    clearInterval(retryTimer);
    clearInterval(cleanupTimer);
    database.close();
  });

  const shutdown = async (): Promise<void> => {
    await app.close();
    process.exit(0);
  };
  process.once("SIGTERM", () => void shutdown());
  process.once("SIGINT", () => void shutdown());

  await app.listen({ host: runtime.host, port: runtime.port });
}

start().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown startup failure";
  process.stderr.write(`Startup failed: ${message}\n`);
  process.exit(1);
});
