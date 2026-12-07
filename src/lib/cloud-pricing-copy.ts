/**
 * Known English strings sent by the live Cloud pricing catalog API
 * (`api.enconvo.com/api/v1/cloud-pricing/catalog`).
 *
 * `scripts/generate-i18n-message-map.mjs` ships a route's translation slice from string literals
 * present in the page and its imports. Listing the catalog's descriptions, promotion labels, and
 * formula units here puts their translations in `/cloud-pricing`'s slice while still falling back
 * cleanly to the API's English text if a new offering ships before the site is rebuilt.
 */
export const CATALOG_DESCRIPTIONS = [
  'Input, output, and cache tokens are priced separately.',
  'Token-based multimodal image generation.',
  'Input and text-output tokens plus a flat charge per generated image.',
  'Per output megapixel, rounded up; at least 100 points an image.',
  'Billed from the requested video duration (3 to 15 seconds) at 1080p (upscaled).',
  'Billed from the requested video duration (3 to 15 seconds) at 360p.',
  'Billed from the requested video duration (3 to 15 seconds) at 4K (upscaled).',
  'Billed from the requested video duration (3 to 15 seconds) at 720p.',
  'Billed per second of generated video; preview generations are 10 seconds.',
  'Billed from the requested video duration at 1080p.',
  'Billed from the requested video duration at 480p.',
  'Billed from the requested video duration at 720p.',
  'Billed from actual audio duration; the final charge has a one-point minimum.',
  'A Chinese character counts as 2 characters, any other character as 1.',
  'Used when duration_seconds is explicitly provided.',
  'Standard API character pricing; temporary provider promotions are not applied.',
  'Billed per second the voice session stays connected, silence included; the final charge has a one-point minimum.',
  'Billed from the audio input and text output tokens OpenAI reports for each file.',
  "Enconvo Cloud rate for HeyGen Voice public catalog speech. This is not a claim about HeyGen's unpublished catalog price. Completed audio only; model clones and Turbo streaming are separate APIs.",
  'Charged only for a page that was read. Local Fetch reads x.com and twitter.com pages with DeepSeek fetch for free.',
  'Free for every signed-in account. Enconvo Cloud web search uses none of your Cloud Points.',
  'Gemini 3 and later: each Google Search a grounded answer runs.',
  'Gemini 2.5 and older: each answer grounded with Google Search, however many searches it runs.',
  'Actual provider-reported total including tokens and server-side tools; no fixed pre-request estimate.',
  "Flat request price using the model's maximum supported request size.",
  'Charged only for pages that come back with text.',
] as const

export const CATALOG_PROMOTION_LABELS = [
  "Newly added — Moonshot's latest Kimi model.",
  "Newly added — Inception's diffusion model, built for fast replies.",
  "Newly added — MiniMax's open-weight M4 flagship.",
  "50% OFF — DeepInfra's promotional price, down from $0.20 input and $0.60 output per 1M tokens.",
] as const

export const CATALOG_UNITS = [
  'image',
  'megapixel',
  'generation',
  'second',
  'minute',
  'hour',
  'character',
  'request',
  'search',
  'search query',
  'grounded prompt',
  'page',
] as const

const KNOWN_CATALOG_COPY = new Set<string>([
  ...CATALOG_DESCRIPTIONS,
  ...CATALOG_PROMOTION_LABELS,
  ...CATALOG_UNITS,
])

/** Translates known live catalog strings through `t`, leaving unrecognized API copy as-is. */
export function translateCatalogCopy(
  text: string,
  t: (source: string) => string
): string {
  return KNOWN_CATALOG_COPY.has(text) ? t(text) : text
}
