import assert from "node:assert/strict";
import test from "node:test";
import { InMemoryRateLimiter } from "../src/utils/rate-limiter.js";

test("limits a key within its window and resets afterward", () => {
  const limiter = new InMemoryRateLimiter(2, 1_000);
  assert.equal(limiter.consume("visitor", 0).allowed, true);
  assert.equal(limiter.consume("visitor", 100).allowed, true);
  const limited = limiter.consume("visitor", 200);
  assert.equal(limited.allowed, false);
  assert.equal(limited.retryAfterSeconds, 1);
  assert.equal(limiter.consume("visitor", 1_001).allowed, true);
});
