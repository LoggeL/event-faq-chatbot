import assert from "node:assert/strict";
import test from "node:test";
import { escapeHtml, isValidEmail, redactEmails } from "../src/utils/privacy.js";

test("redacts email addresses before LLM requests", () => {
  assert.equal(
    redactEmails("Write to Person.Name+chat@example.com please"),
    "Write to [email redacted] please",
  );
});

test("validates handoff emails without pretending to verify ownership", () => {
  assert.equal(isValidEmail("visitor@example.com"), true);
  assert.equal(isValidEmail("not-an-email"), false);
});

test("escapes transcript HTML", () => {
  assert.equal(escapeHtml('<img src=x onerror="alert(1)">'), "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
});
