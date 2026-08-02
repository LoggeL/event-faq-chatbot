import assert from "node:assert/strict";
import test from "node:test";
import { loadEventBundles, publicEventConfig } from "../src/config-loader.js";

const appRoot = process.cwd();
const eventEnvironment = {
  BOOMONT_SUPPORT_EMAIL: "boomont-support@example.org",
  SNOWDAY_SUPPORT_EMAIL: "snowday-support@example.org",
};

test("loads isolated bilingual event bundles", () => {
  const bundles = loadEventBundles(appRoot, eventEnvironment);
  assert.deepEqual([...bundles.keys()], ["boomont", "snowday"]);
  assert.match(bundles.get("boomont")!.knowledge.markdown, /more spooky than scary/i);
  assert.match(bundles.get("snowday")!.knowledge.markdown, /Galleria Dallas/);
});

test("public config omits support and file paths", () => {
  const event = loadEventBundles(appRoot, eventEnvironment).get("boomont")!;
  const publicConfig = publicEventConfig(event.config) as unknown as Record<string, unknown>;
  assert.equal(publicConfig.supportEmail, undefined);
  assert.equal(publicConfig.knowledgeFile, undefined);
  assert.equal(publicConfig.dynamicDataFile, undefined);
  assert.equal(publicConfig.name, "The BooMont");
});
