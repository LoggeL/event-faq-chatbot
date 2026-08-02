import assert from "node:assert/strict";
import test from "node:test";
import { parseRuntimeConfig } from "../src/env.js";

const validEnvironment = {
  OPENROUTER_API_KEY: "sk-or-test-value",
  OPENROUTER_MODEL: "openai/gpt-5.6-luna",
  RESEND_API_KEY: "re_test-value",
  RESEND_FROM: "Event Chat <chat@logge.top>",
};

test("production provider credentials are mandatory", () => {
  assert.throws(() => parseRuntimeConfig({}, "/tmp/event-chat-test"), {
    message: /OPENROUTER_API_KEY/,
  });
});

test("runtime defaults to medium reasoning", () => {
  const config = parseRuntimeConfig(validEnvironment, "/tmp/event-chat-test");
  assert.equal(config.openRouter.model, "openai/gpt-5.6-luna");
  assert.equal(config.openRouter.reasoningEffort, "medium");
  assert.equal(config.retentionDays, 30);
});

test("only medium and high reasoning are accepted", () => {
  assert.throws(
    () =>
      parseRuntimeConfig(
        { ...validEnvironment, OPENROUTER_REASONING_EFFORT: "low" },
        "/tmp/event-chat-test",
      ),
    { message: /medium or high/ },
  );
});
