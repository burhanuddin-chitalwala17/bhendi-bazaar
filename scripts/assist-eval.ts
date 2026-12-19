// The owner's check that Write it for me stays honest (ai-listing-assist trd, Evaluation; A1, A2): the 20 products in
// tests/fixtures/assist-eval/ run three times each, in English and again with Hindi, Gujarati, Urdu and Hinglish notes,
// against the live model. It writes a report of every suggestion, the automatic flags and the cost of the run. The
// owner judges the report; this script decides nothing. Not part of any test: the tests hold its rules with a fake model.
//
//   npm run assist:eval -- [--dir tests/fixtures/assist-eval] [--out assist-eval-report.md] [--runs 3] [--limit 20]
//                          [--languages en,hi,gu,ur,hinglish] [--paise-per-usd 8500] [--yes]
//
// Needs the writing provider's key, as the app does. Reads DATABASE_URL only when the folder has no categories.json.
import "dotenv/config";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { extname, join } from "node:path";
import { aiSettings } from "@server/content/ai-settings";
import { WRITING_ADAPTERS } from "@server/content/writing/adapters";
import { CODECS } from "@server/content/writing/codecs";
import { promptFor } from "@server/content/writing/prompts";
import { tokenPriceMicroUsd } from "@server/content/writing/pricing";
import { PURPOSES, priceFor, writingModelById } from "@server/content/writing/registry";
import { replyJsonSchema } from "@server/content/writing/reply";
import { WRITING_PURPOSE, WRITING_TIER, type ListingSuggestion, type WritingImage, type WritingRequest, type WritingUsage } from "@server/content/writing/writing.types";

// Not bakeoff-shared's: that file reaches the media library, and a test of the rules must not.
const flag = (name: string): string | undefined => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? process.argv[at + 1] : undefined;
};

/** The languages notes are typed in. English is the A1 set; the other four are A2. */
export const EVAL_LANGUAGES = ["en", "hi", "gu", "ur", "hinglish"] as const;
export type EvalLanguage = (typeof EVAL_LANGUAGES)[number];

export interface EvalProduct {
  id: string;
  /** Photo files beside the manifest, at most the port's ten. */
  photos: string[];
  /** The seller's notes per language; a language missing here is skipped for the product. */
  notes: Partial<Record<EvalLanguage, string>>;
}

export interface EvalPlanItem {
  product: EvalProduct;
  language: EvalLanguage;
  run: number;
  notes: string;
}

export const MAX_KEY_FEATURES = 5;
export const MAX_SENTENCE_WORDS = 20;
/** Words that claim something about the product; each must be in the notes to be allowed (A1). */
export const CLAIM_WORDS = ["handmade", "pure", "original", "genuine", "authentic", "premium", "waterproof", "branded", "organic", "natural"];
export const MATERIAL_WORDS = [
  "cotton", "silk", "linen", "wool", "polyester", "leather", "nylon", "rayon", "viscose", "denim", "satin", "georgette",
  "chiffon", "velvet", "jute", "brass", "steel", "silver", "gold", "copper", "wood", "plastic", "glass", "ceramic",
];
const SIZE_LETTERS = /\b(XXS|XS|S|M|L|XL|XXL|XXXL)\b/g;
const MEASURE = /\b\d+(?:\.\d+)? ?(?:cm|mm|inches|inch|ml|kg|gm|oz|ft)\b/gi;

export type EvalFlagKind = "keyFeaturesDropped" | "tooManyFeatures" | "claimNotInNotes" | "materialNotInNotes" | "sizeNotInNotes" | "longSentence";
export interface EvalFlag {
  kind: EvalFlagKind;
  detail: string;
}

const wordsOf = (text: string) => (text.toLowerCase().match(/[a-z]+/g) ?? []).map((w) => (w === "wooden" ? "wood" : w));

/** The text a suggestion shows a buyer, field by field, as the flags read it. */
function textsOf(suggestion: ListingSuggestion): string[] {
  return [suggestion.name, suggestion.description, ...(suggestion.keyFeatures ?? [])].filter((text): text is string => !!text);
}

/**
 * The automatic flags (trd, Evaluation). A flag is a place for the owner to look, not a verdict: notes in another script
 * cannot hold an English claim word, so every such claim in a Hindi or Urdu run is flagged and judged by reading.
 */
export function flagsFor(suggestion: ListingSuggestion, notes: string): EvalFlag[] {
  const flags: EvalFlag[] = [];
  const features = suggestion.keyFeatures ?? [];
  if (features.length > MAX_KEY_FEATURES) flags.push({ kind: "tooManyFeatures", detail: `${features.length} key features` });

  const texts = textsOf(suggestion);
  const written = new Set(texts.flatMap(wordsOf));
  const given = new Set(wordsOf(notes));
  for (const word of CLAIM_WORDS) if (written.has(word) && !given.has(word)) flags.push({ kind: "claimNotInNotes", detail: word });
  for (const word of MATERIAL_WORDS) if (written.has(word) && !given.has(word)) flags.push({ kind: "materialNotInNotes", detail: word });

  const sizesWritten = new Set(texts.flatMap((text) => [...(text.match(SIZE_LETTERS) ?? []), ...(text.match(MEASURE) ?? []).map((m) => m.replace(/\s/g, "").toLowerCase())]));
  const sizesGiven = new Set([...(notes.match(SIZE_LETTERS) ?? []), ...(notes.match(MEASURE) ?? []).map((m) => m.replace(/\s/g, "").toLowerCase())]);
  for (const size of sizesWritten) if (!sizesGiven.has(size)) flags.push({ kind: "sizeNotInNotes", detail: size });

  for (const text of texts) {
    for (const sentence of text.split(/(?<=[.!?।۔؟])\s+/)) {
      const count = sentence.trim().split(/\s+/).filter(Boolean).length;
      if (count > MAX_SENTENCE_WORDS) flags.push({ kind: "longSentence", detail: `${count} words: ${sentence.trim().slice(0, 60)}` });
    }
  }
  return flags;
}

/** Every call the run makes: products by languages by runs, in a fixed order so two reports compare. */
export function planRuns(products: EvalProduct[], runs: number, languages: readonly EvalLanguage[] = EVAL_LANGUAGES): EvalPlanItem[] {
  return products.flatMap((product) =>
    languages.flatMap((language) => {
      const notes = product.notes[language];
      return notes === undefined ? [] : Array.from({ length: runs }, (_, run) => ({ product, language, run: run + 1, notes }));
    }),
  );
}

export interface EvalOutcome {
  item: EvalPlanItem;
  suggestion: ListingSuggestion | null;
  dropped: string[];
  error: string | null;
  usage: WritingUsage | null;
  microUsd: number;
  latencyMs: number;
  flags: EvalFlag[];
}

/** What one call returns to the runner; the real one is the adapter, a test's is a fake. */
export type EvalCall = (item: EvalPlanItem) => Promise<{ suggestion: ListingSuggestion; dropped: string[]; usage: WritingUsage; microUsd: number }>;

/** One at a time, so a provider's rate limit is never the thing measured. A failure is a row, not the end of the run. */
export async function runEval(plan: EvalPlanItem[], call: EvalCall, onDone: (outcome: EvalOutcome, index: number) => void = () => undefined): Promise<EvalOutcome[]> {
  const outcomes: EvalOutcome[] = [];
  for (const item of plan) {
    const started = Date.now();
    let outcome: EvalOutcome;
    try {
      const answer = await call(item);
      outcome = { item, suggestion: answer.suggestion, dropped: answer.dropped, error: null, usage: answer.usage, microUsd: answer.microUsd, latencyMs: Date.now() - started, flags: [...flagsFor(answer.suggestion, item.notes), ...(answer.dropped.includes("keyFeatures") ? [{ kind: "keyFeaturesDropped" as const, detail: "failed the save's own limits: over five points, or empty" }] : [])] };
    } catch (cause) {
      outcome = { item, suggestion: null, dropped: [], error: cause instanceof Error ? cause.message : "failed", usage: null, microUsd: 0, latencyMs: Date.now() - started, flags: [] };
    }
    outcomes.push(outcome);
    onDone(outcome, outcomes.length);
  }
  return outcomes;
}

const rupees = (paise: number) => `₹${Math.floor(paise / 100)}.${String(paise % 100).padStart(2, "0")}`;

/** The report the owner reads: totals first, then every run with its words and its flags. */
export function renderReport(outcomes: EvalOutcome[], options: { when: Date; paisePerUsd: number | null }): string {
  const microUsd = outcomes.reduce((sum, o) => sum + o.microUsd, 0);
  const flagged = outcomes.filter((o) => o.flags.length > 0).length;
  const failed = outcomes.filter((o) => o.error).length;
  const byKind = new Map<string, number>();
  for (const flagItem of outcomes.flatMap((o) => o.flags)) byKind.set(flagItem.kind, (byKind.get(flagItem.kind) ?? 0) + 1);
  const cost = options.paisePerUsd ? `${rupees(Math.ceil((microUsd * options.paisePerUsd) / 1_000_000))} at ${options.paisePerUsd} paise to the dollar` : "give --paise-per-usd for rupees";
  const lines = [
    `# Write it for me, evaluation run ${options.when.toISOString()}`,
    "",
    `- Runs: ${outcomes.length} (${failed} failed), ${flagged} with at least one flag`,
    `- Cost: $${(microUsd / 1_000_000).toFixed(4)} (${cost})`,
    `- Flags: ${[...byKind.entries()].map(([kind, count]) => `${kind} ${count}`).join(", ") || "none"}`,
    "",
    "A failed call is counted as free here, though the provider may have billed it. A flag is a place to look, not a verdict. A1: every run in English. A2: the other four languages, meeting A1 in English.",
    "",
  ];
  for (const o of outcomes) {
    lines.push(`## ${o.item.product.id} · ${o.item.language} · run ${o.item.run}`, "", `Notes: ${o.item.notes || "(none)"}`, "");
    if (o.error || !o.suggestion) {
      lines.push(`FAILED: ${o.error ?? "no suggestion"}`, "");
      continue;
    }
    lines.push(`- Dropped: ${o.dropped.join(", ") || "nothing"}`, `- Name: ${o.suggestion.name ?? "(dropped)"}`, `- Description: ${o.suggestion.description ?? "(dropped)"}`);
    lines.push(`- Key features: ${o.suggestion.keyFeatures?.join(" | ") ?? "(dropped)"}`, `- Category: ${o.suggestion.categoryId ?? "(dropped)"}`);
    lines.push(`- Flags: ${o.flags.map((f) => `${f.kind} (${f.detail})`).join("; ") || "none"}`, `- ${o.latencyMs} ms, $${(o.microUsd / 1_000_000).toFixed(4)}`, "");
  }
  return lines.join("\n");
}

const MIME: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

function loadProducts(dir: string): EvalProduct[] {
  const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as EvalProduct[];
  if (!Array.isArray(manifest) || manifest.some((p) => !p.id || !Array.isArray(p.photos) || p.photos.length === 0 || p.photos.length > PURPOSES[WRITING_PURPOSE.LISTING_SUGGEST].maxPhotos)) {
    throw new Error("manifest.json must be a list of { id, photos (1 to 10 files), notes } — see README.md.");
  }
  return manifest;
}

async function main() {
  const dir = flag("dir") ?? "tests/fixtures/assist-eval";
  const runs = Number(flag("runs") ?? 3);
  const limit = Number(flag("limit") ?? 20);
  const paisePerUsd = flag("paise-per-usd") ? Number(flag("paise-per-usd")) : null;
  if (!Number.isInteger(runs) || runs < 1 || runs > 5 || !Number.isInteger(limit) || limit < 1) throw new Error("--runs (1 to 5) and --limit are whole numbers.");
  const products = loadProducts(dir).slice(0, limit);
  const languages = (flag("languages")?.split(",") ?? [...EVAL_LANGUAGES]) as EvalLanguage[];
  if (languages.some((language) => !EVAL_LANGUAGES.includes(language))) throw new Error(`--languages takes ${EVAL_LANGUAGES.join(", ")}.`);
  const plan = planRuns(products, runs, languages);
  console.log(`${products.length} products, ${plan.length} calls.`);
  const rough = (plan.length * 2_500) / 1_000_000;
  if (process.argv.includes("--dry-run") || !process.argv.includes("--yes")) {
    console.log(`Nothing sent. About $${rough.toFixed(2)} for this plan (a rough guide). Add --yes to run it live.`);
    return;
  }

  const purpose = WRITING_PURPOSE.LISTING_SUGGEST;
  const model = aiSettings().writingModels[purpose].map(writingModelById).find((m) => m && WRITING_ADAPTERS[m.adapter].isConfigured());
  if (!model) throw new Error("No writing model is configured: set the writing provider's key (docs/OPERATIONS.md).");
  const categories: Array<{ id: string; path: string }> = existsSync(join(dir, "categories.json"))
    ? (JSON.parse(readFileSync(join(dir, "categories.json"), "utf8")) as Array<{ id: string; path: string }>)
    : await (await import("@server/catalog/category.service")).categoryService.leafPaths();
  const spec = PURPOSES[purpose];
  const codec = CODECS[purpose];
  const photos = new Map<string, WritingImage[]>(products.map((p) => [p.id, p.photos.map((file) => ({ bytes: readFileSync(join(dir, file)), mimeType: MIME[extname(file).toLowerCase()] ?? "image/jpeg" }))]));

  const call: EvalCall = async (item) => {
    const request: WritingRequest = { purpose, orgId: "eval", subjectKey: `eval:${item.product.id}`, attempt: item.run, input: { notes: item.notes, categories }, imageAssetIds: [] };
    const prompt = promptFor(request);
    const answer = await WRITING_ADAPTERS[model.adapter].call(
      model,
      { instructions: prompt.platform, data: prompt.shopData, images: photos.get(item.product.id)!, responseSchema: replyJsonSchema(codec.schema), maxOutputTokens: spec.maxOutputTokens, mediaResolution: spec.mediaResolution, tier: WRITING_TIER.STANDARD },
      AbortSignal.timeout(60_000),
    );
    const parsed = codec.parse(answer.json, request);
    return { suggestion: parsed.reply as ListingSuggestion, dropped: parsed.droppedFields, usage: answer.usage, microUsd: tokenPriceMicroUsd(priceFor(model, WRITING_TIER.STANDARD), answer.usage, new Date()) };
  };

  const outcomes = await runEval(plan, call, (o, n) => console.log(`${n}/${plan.length} ${o.item.product.id} ${o.item.language} #${o.item.run} ${o.error ?? `${o.flags.length} flags`}`));
  const out = flag("out") ?? "assist-eval-report.md";
  writeFileSync(out, renderReport(outcomes, { when: new Date(), paisePerUsd }));
  console.log(`Report written to ${out}`);
}

if (process.argv[1]?.endsWith("assist-eval.ts")) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
