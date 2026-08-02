import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import type {
  EventBundle,
  EventConfig,
  EventDynamicData,
  KnowledgeDocument,
  LocalizedText,
  PublicEventConfig,
} from "./types.js";
import {
  JsonDynamicDataAdapter,
  type DynamicDataAdapter,
} from "./adapters/dynamic-data.js";

function readJson<T>(path: string): T {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch (error) {
    throw new Error(`Unable to load JSON file ${path}`, { cause: error });
  }
}

function interpolateEnvironment(value: unknown, env: NodeJS.ProcessEnv): unknown {
  if (typeof value === "string") {
    return value.replace(/\$\{([A-Z0-9_]+)\}/g, (_match, name: string) => {
      const replacement = env[name]?.trim();
      if (!replacement) {
        throw new Error(`Missing event configuration setting: ${name}`);
      }
      return replacement;
    });
  }
  if (Array.isArray(value)) {
    return value.map((item) => interpolateEnvironment(item, env));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        interpolateEnvironment(item, env),
      ]),
    );
  }
  return value;
}

function isLocalizedText(value: unknown): value is LocalizedText {
  if (!value || typeof value !== "object") return false;
  const localized = value as Record<string, unknown>;
  return typeof localized.en === "string" && typeof localized.es === "string";
}

function assertHttpUrl(value: string, label: string): void {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error();
  } catch {
    throw new Error(`${label} must be an http(s) URL`);
  }
}

function assertEmail(value: string, label: string): void {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
    throw new Error(`${label} must be a valid email address`);
  }
}

function validateEventConfig(config: EventConfig, file: string): void {
  if (!/^[a-z0-9-]+$/.test(config.id)) throw new Error(`Invalid event id in ${file}`);
  if (!config.name || !config.logoUrl) throw new Error(`Missing event identity in ${file}`);
  if (!isLocalizedText(config.welcomeMessage)) {
    throw new Error(`Missing bilingual welcomeMessage in ${file}`);
  }
  for (const [name, color] of Object.entries(config.theme)) {
    if (!/^#[0-9a-f]{6}$/i.test(color)) {
      throw new Error(`Invalid theme color ${name} in ${file}`);
    }
  }
  assertHttpUrl(config.ticketUrl, `${file} ticketUrl`);
  if (config.privacyUrl) assertHttpUrl(config.privacyUrl, `${file} privacyUrl`);
  assertEmail(config.supportEmail, `${file} supportEmail`);
}

function loadKnowledge(path: string, file: string): KnowledgeDocument {
  const markdown = readFileSync(path, "utf8").trim();
  if (markdown.length < 100) throw new Error(`Knowledge document is empty: ${file}`);
  return { markdown };
}

export function loadEventBundles(
  appRoot: string,
  env: NodeJS.ProcessEnv = process.env,
  dynamicDataAdapter: DynamicDataAdapter = new JsonDynamicDataAdapter(appRoot),
): Map<string, EventBundle> {
  const configDirectory = resolve(appRoot, "config");
  const files = readdirSync(configDirectory)
    .filter((file) => file.endsWith(".json"))
    .sort();
  if (files.length === 0) throw new Error("No event configuration files found");

  const bundles = new Map<string, EventBundle>();
  for (const file of files) {
    const configPath = resolve(configDirectory, file);
    const rawConfig = readJson<unknown>(configPath);
    const config = interpolateEnvironment(rawConfig, env) as EventConfig;
    validateEventConfig(config, file);
    if (bundles.has(config.id)) throw new Error(`Duplicate event id: ${config.id}`);

    const knowledgePath = resolve(appRoot, config.knowledgeFile);
    const knowledge = loadKnowledge(knowledgePath, config.knowledgeFile);
    const dynamicData: EventDynamicData = dynamicDataAdapter.load(config);
    if (dynamicData.ticketUrl) {
      assertHttpUrl(dynamicData.ticketUrl, `${config.dynamicDataFile} ticketUrl`);
    }

    bundles.set(config.id, { config, knowledge, dynamicData });
  }
  return bundles;
}

export function publicEventConfig(config: EventConfig): PublicEventConfig {
  const result: PublicEventConfig = {
    id: config.id,
    name: config.name,
    logoUrl: config.logoUrl,
    theme: config.theme,
    welcomeMessage: config.welcomeMessage,
    ticketUrl: config.ticketUrl,
  };
  if (config.privacyUrl) result.privacyUrl = config.privacyUrl;
  return result;
}
