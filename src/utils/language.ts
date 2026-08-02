import type { Locale } from "../types.js";

const SPANISH_MARKERS = [
  "¿",
  "¡",
  " dónde ",
  " cuánto ",
  " cuándo ",
  " horario ",
  " bolet",
  " entrada",
  " estacionamiento",
  " puedo ",
  " quiero ",
  " ayuda",
  " gracias",
  " precio",
];

export function normalizeLocale(value: unknown): Locale {
  return typeof value === "string" && value.toLowerCase().startsWith("es") ? "es" : "en";
}

export function detectLocale(message: string, preferred: Locale): Locale {
  const normalized = ` ${message.toLocaleLowerCase()} `;
  const spanishScore = SPANISH_MARKERS.reduce(
    (score, marker) => score + (normalized.includes(marker) ? 1 : 0),
    0,
  );
  if (spanishScore > 0 || /[áéíóúñü]/i.test(message)) return "es";
  return preferred;
}
