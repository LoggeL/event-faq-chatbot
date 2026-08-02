import assert from "node:assert/strict";
import test from "node:test";
import { detectLocale, normalizeLocale } from "../src/utils/language.js";

test("normalizes browser locales", () => {
  assert.equal(normalizeLocale("es-MX"), "es");
  assert.equal(normalizeLocale("en-US"), "en");
  assert.equal(normalizeLocale(undefined), "en");
});

test("Spanish messages override an English browser preference", () => {
  assert.equal(detectLocale("¿Dónde puedo estacionar?", "en"), "es");
});

test("short neutral follow-ups preserve the conversation preference", () => {
  assert.equal(detectLocale("And tickets?", "en"), "en");
  assert.equal(detectLocale("Y niños?", "es"), "es");
});
