import { z } from "zod";
import {
  KEY_FEATURE_MAX,
  KEY_FEATURES_MAX,
  PRODUCT_DESCRIPTION_MAX,
  PRODUCT_NAME_MAX,
  PRODUCT_NAME_MIN,
} from "@server/catalog/product-text-limits";
import { stripContacts } from "@server/content/writing/contact-stripper";
import {
  CHAT_READ_FIELDS,
  CHAT_READ_INTENT,
  VIDEO_SEEN,
  VOICE_HEARD,
  VOICE_LANGUAGE,
  VOICE_NUMBER_KINDS,
  type AnswerReadReply,
  type BulkGroupReply,
  type ChatReadField,
  type ChatReadInput,
  type ChatReadNumber,
  type ChatReadReply,
  type ListingSuggestField,
  type ListingSuggestion,
  type VoiceHeard,
  type VoiceHeardNumber,
  type VoiceLanguage,
  type VideoMoment,
  type VideoReadReply,
  type VideoSeen,
  type VoiceTranscribeReply,
} from "@server/content/writing/writing.types";

/**
 * A reply is stripped, then parsed, field by field, and never repaired (ai-listing-assist trd D6;
 * hld.md D5). The schema the model is asked for is a request, not a guarantee: providers document
 * adherence as best-effort, so every field is checked again here against the product save's own limits.
 */

/** What the model is asked to return; the JSON schema it is sent is derived from this. */
export const listingSuggestReplySchema = z
  .object({
    name: z.string(),
    description: z.string(),
    keyFeatures: z.array(z.string()),
    categoryId: z.string(),
  })
  .strict();

/**
 * The JSON schema sent as `responseJsonSchema`. Zod 4 adds `$schema`, which the provider does not
 * need, so it is dropped; `additionalProperties: false` is accepted (INTEGRATIONS, 2026-12-16).
 */
export function replyJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _dropped, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest;
}

/** How a reply ended, in the ledger's words. */
export const REPLY_OUTCOME = { DONE: "DONE", PARTLY_DROPPED: "PARTLY_DROPPED", DROPPED: "DROPPED" } as const;
export type ReplyOutcome = (typeof REPLY_OUTCOME)[keyof typeof REPLY_OUTCOME];

export interface ParsedReply {
  reply: ListingSuggestion;
  droppedFields: ListingSuggestField[];
  contactStripped: boolean;
  outcome: ReplyOutcome;
}

const nameField = z.string().trim().min(PRODUCT_NAME_MIN).max(PRODUCT_NAME_MAX);
const descriptionField = z.string().trim().min(1).max(PRODUCT_DESCRIPTION_MAX);
const featuresField = z.array(z.string().trim().min(1).max(KEY_FEATURE_MAX)).min(1).max(KEY_FEATURES_MAX);

/**
 * Parse a `LISTING_SUGGEST` reply. `categoryIds` is the platform's live leaf categories, which the
 * caller reads; a category outside it is dropped (programme Q45). Fields not asked for are ignored.
 */
export function parseListingSuggestReply(raw: unknown, categoryIds: ReadonlySet<string>): ParsedReply {
  const source = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  let contactStripped = false;
  const strip = (value: unknown): unknown => {
    if (typeof value !== "string") return value;
    const result = stripContacts(value);
    contactStripped ||= result.stripped;
    return result.text;
  };

  const reply: ListingSuggestion = {};
  const droppedFields: ListingSuggestField[] = [];

  const name = nameField.safeParse(strip(source.name));
  if (name.success) reply.name = name.data;
  else droppedFields.push("name");

  const description = descriptionField.safeParse(strip(source.description));
  if (description.success) reply.description = description.data;
  else droppedFields.push("description");

  // A point emptied by stripping is gone, not a reason to lose the others.
  const points = Array.isArray(source.keyFeatures)
    ? source.keyFeatures.map(strip).filter((point) => typeof point !== "string" || point.trim() !== "")
    : source.keyFeatures;
  const features = featuresField.safeParse(points);
  if (features.success) reply.keyFeatures = features.data;
  else droppedFields.push("keyFeatures");

  const categoryId = typeof source.categoryId === "string" ? source.categoryId.trim() : "";
  if (categoryIds.has(categoryId)) reply.categoryId = categoryId;
  else droppedFields.push("categoryId");

  const outcome =
    droppedFields.length === 0 ? REPLY_OUTCOME.DONE : droppedFields.length === 4 ? REPLY_OUTCOME.DROPPED : REPLY_OUTCOME.PARTLY_DROPPED;
  return { reply, droppedFields, contactStripped, outcome };
}

// ---- BULK_GROUP (bulk-photo-drop D3) --------------------------------------------------------------------------

/** What the model is asked to return. Colours are a list because a numeric-keyed map does not survive a JSON schema. */
export const bulkGroupReplySchema = z
  .object({
    groups: z.array(
      z.object({
        photos: z.array(z.number().int()),
        label: z.string(),
        familyKey: z.string().nullable(),
        colours: z.array(z.object({ photo: z.number().int(), colour: z.string() }).strict()),
      }).strict(),
    ),
    notSure: z.array(z.number().int()),
  })
  .strict();

export const BULK_LABEL_MAX = 40;
const COLOUR_MAX = 30;

export interface ParsedBulkReply {
  reply: BulkGroupReply;
  /** Photo numbers the model left out or numbered outside 1..N, which went to Not sure (programme Q16). */
  placedByUs: number[];
  contactStripped: boolean;
  outcome: ReplyOutcome;
}

/**
 * Every photo number from 1 to `photos` ends in exactly one place, and nothing is dropped (programme Q16): a missing
 * or out-of-range number goes to Not sure, a duplicate stays in its first group, a label is cut to 40 characters.
 * A reply that is not the shape asked for is `DROPPED` with nothing in it, which the caller treats as a failure.
 */
export function parseBulkGroupReply(raw: unknown, photos: number): ParsedBulkReply {
  const shape = bulkGroupReplySchema.safeParse(raw);
  if (!shape.success) return { reply: { groups: [], notSure: [] }, placedByUs: [], contactStripped: false, outcome: REPLY_OUTCOME.DROPPED };
  let contactStripped = false;
  const clean = (text: string, max: number) => {
    const result = stripContacts(text);
    contactStripped ||= result.stripped;
    return result.text.trim().slice(0, max).trim();
  };
  const seen = new Set<number>();
  const take = (numbers: readonly number[]) => numbers.filter((n) => n >= 1 && n <= photos && !seen.has(n) && seen.add(n));

  const groups: BulkGroupReply["groups"] = [];
  for (const group of shape.data.groups) {
    const members = take(group.photos);
    if (members.length === 0) continue;
    const colours: Record<number, string> = {};
    for (const { photo, colour } of group.colours) {
      const name = clean(colour, COLOUR_MAX);
      if (members.includes(photo) && name) colours[photo] = name;
    }
    const familyKey = group.familyKey ? clean(group.familyKey, COLOUR_MAX).toLowerCase() : "";
    groups.push({ photos: members, label: clean(group.label, BULK_LABEL_MAX) || `Product ${groups.length + 1}`, familyKey: familyKey || null, colours: familyKey ? colours : {} });
  }
  const notSure = take(shape.data.notSure);
  const placedByUs: number[] = [];
  for (let n = 1; n <= photos; n++) if (!seen.has(n)) placedByUs.push(n);
  return {
    reply: { groups, notSure: [...notSure, ...placedByUs] },
    placedByUs,
    contactStripped,
    outcome: placedByUs.length > 0 ? REPLY_OUTCOME.PARTLY_DROPPED : REPLY_OUTCOME.DONE,
  };
}

// ---- ANSWER_READ (bulk-photo-drop D7) --------------------------------------------------------------------------

/** What the model is asked to return: the keys of the permitted answers the text names, or an empty list. */
export const answerReadReplySchema = z.object({ answers: z.array(z.string()) }).strict();

/**
 * Only a key the caller offered survives, once. A reply of the wrong shape is `DROPPED`; a key we do not offer is dropped
 * (`PARTLY_DROPPED`); an empty list is a real answer, "fits none", and the caller says so (it is not a failure).
 */
export function parseAnswerReadReply(raw: unknown, allowed: ReadonlySet<string>): { reply: AnswerReadReply; outcome: ReplyOutcome } {
  const shape = answerReadReplySchema.safeParse(raw);
  if (!shape.success) return { reply: { keys: [] }, outcome: REPLY_OUTCOME.DROPPED };
  const keys = [...new Set(shape.data.answers.map((key) => key.trim()).filter((key) => allowed.has(key)))];
  return { reply: { keys }, outcome: keys.length < new Set(shape.data.answers).size ? REPLY_OUTCOME.PARTLY_DROPPED : REPLY_OUTCOME.DONE };
}

// ---- VOICE_TRANSCRIBE (voice-input D4) -------------------------------------------------------------------------

/** What the model is asked to return: the words, the language, what was heard, and the numbers as digits. */
export const voiceTranscribeReplySchema = z
  .object({
    text: z.string(),
    language: z.enum(Object.values(VOICE_LANGUAGE) as [string, ...string[]]),
    heard: z.enum(Object.values(VOICE_HEARD) as [string, ...string[]]),
    numbers: z.array(
      z
        .object({ kind: z.enum(VOICE_NUMBER_KINDS), amount: z.string(), unit: z.string().nullable(), perSet: z.number().int().nullable() })
        .strict(),
    ),
  })
  .strict();

/** Two minutes of speech is about 1,500 characters; the box holds 2,000 (voice-input Q12). */
export const VOICE_TEXT_MAX = 2_000;
const HEARD_UNIT_MAX = 20;

/** The digit sets a note may be written in, read as ASCII so "₹१५०" is the amount 150. */
const DIGIT_SETS = ["०-९", "૦-૯", "٠-٩", "۰-۹"];
function asciiDigits(value: string): string {
  let out = value;
  for (const set of DIGIT_SETS) {
    const zero = set.codePointAt(0)!;
    out = out.replace(new RegExp(`[${set}]`, "g"), (digit) => String(digit.codePointAt(0)! - zero));
  }
  return out;
}

const EMPTY_VOICE: VoiceTranscribeReply = { text: "", language: VOICE_LANGUAGE.EN, heard: VOICE_HEARD.NOTHING, numbers: [], contactHeard: false };

/** Per field, never repaired: text cut at 2,000, a number without digits dropped. Contacts are marked and removed only when `strip` (the purpose's declaration, Q13). */
export function parseVoiceTranscribeReply(raw: unknown, options: { strip: boolean }): { reply: VoiceTranscribeReply; contactHeard: boolean; outcome: ReplyOutcome } {
  const shape = voiceTranscribeReplySchema.safeParse(raw);
  if (!shape.success) return { reply: EMPTY_VOICE, contactHeard: false, outcome: REPLY_OUTCOME.DROPPED };
  let dropped = false;
  let text = shape.data.text.trim();
  if (text.length > VOICE_TEXT_MAX) {
    text = text.slice(0, VOICE_TEXT_MAX).trim();
    dropped = true;
  }
  const contacts = stripContacts(text);
  if (options.strip) text = contacts.text;
  const numbers: VoiceHeardNumber[] = [];
  for (const heard of shape.data.numbers) {
    const amount = asciiDigits(heard.amount).replace(/[,\s]/g, "");
    if (!/^\d+(?:\.\d+)?$/.test(amount)) {
      dropped = true;
      continue;
    }
    const unit = heard.unit?.trim().slice(0, HEARD_UNIT_MAX) || null;
    numbers.push({ kind: heard.kind, amount, unit, perSet: heard.perSet !== null && heard.perSet >= 2 ? heard.perSet : null });
  }
  const reply: VoiceTranscribeReply = { text, language: shape.data.language as VoiceLanguage, heard: shape.data.heard as VoiceHeard, numbers, contactHeard: contacts.stripped };
  return { reply, contactHeard: contacts.stripped, outcome: dropped ? REPLY_OUTCOME.PARTLY_DROPPED : REPLY_OUTCOME.DONE };
}

// ---- VIDEO_READ (video-input D4) --------------------------------------------------------------------------------

/** What the model is asked to return: the suggestion's four fields, the words spoken, what was seen, and up to four moments as `MM:SS`. */
export const videoReadReplySchema = z
  .object({
    name: z.string(),
    description: z.string(),
    keyFeatures: z.array(z.string()),
    categoryId: z.string(),
    text: z.string(),
    language: z.enum(Object.values(VOICE_LANGUAGE) as [string, ...string[]]),
    heard: z.enum(Object.values(VOICE_HEARD) as [string, ...string[]]),
    numbers: z.array(
      z.object({ kind: z.enum(VOICE_NUMBER_KINDS), amount: z.string(), unit: z.string().nullable(), perSet: z.number().int().nullable() }).strict(),
    ),
    seen: z.enum(Object.values(VIDEO_SEEN) as [string, ...string[]]),
    moments: z.array(z.object({ at: z.string(), caption: z.string() }).strict()),
  })
  .strict();

export const VIDEO_MOMENTS_MAX = 4;
export const VIDEO_CAPTION_MAX = 80;
/** Two moments this close show the same thing. */
const MOMENT_MIN_GAP_MS = 1_000;

/** `MM:SS` or `H:MM:SS` as milliseconds; null for anything else. */
export function momentMs(at: string): number | null {
  const match = /^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)$/.exec(at.trim());
  if (!match) return null;
  const [, hours, minutes, seconds] = match;
  return ((Number(hours ?? 0) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000;
}

const EMPTY_VIDEO: VideoReadReply = { suggestion: {}, transcript: EMPTY_VOICE, seen: VIDEO_SEEN.NOTHING_SHOWN, moments: [] };

/**
 * Per field, never repaired. The suggestion is parsed and stripped as `LISTING_SUGGEST`'s is; the words are marked and not
 * stripped (the shop's own, ADR-0089 decision 4); a moment outside the video, unreadable, or too near another is dropped, a
 * caption loses contact details and is cut at 80 characters, and no more than four are kept. A reply of the wrong shape is `DROPPED`.
 */
export function parseVideoReadReply(raw: unknown, categoryIds: ReadonlySet<string>, durationMs: number): { reply: VideoReadReply; contactStripped: boolean; outcome: ReplyOutcome } {
  const shape = videoReadReplySchema.safeParse(raw);
  if (!shape.success) return { reply: EMPTY_VIDEO, contactStripped: false, outcome: REPLY_OUTCOME.DROPPED };
  const read = shape.data;
  const suggestion = parseListingSuggestReply({ name: read.name, description: read.description, keyFeatures: read.keyFeatures, categoryId: read.categoryId }, categoryIds);
  const transcript = parseVoiceTranscribeReply({ text: read.text, language: read.language, heard: read.heard, numbers: read.numbers }, { strip: false });
  let dropped = suggestion.outcome === REPLY_OUTCOME.PARTLY_DROPPED || transcript.outcome !== REPLY_OUTCOME.DONE;
  let captionStripped = false;
  const moments: VideoMoment[] = [];
  for (const moment of read.moments) {
    const atMs = momentMs(moment.at);
    const caption = stripContacts(moment.caption);
    captionStripped ||= caption.stripped;
    const text = caption.text.trim().slice(0, VIDEO_CAPTION_MAX).trim();
    const near = moments.some((kept) => Math.abs(kept.atMs - (atMs ?? -1)) < MOMENT_MIN_GAP_MS);
    if (atMs === null || atMs >= durationMs || text === "" || near || moments.length >= VIDEO_MOMENTS_MAX) {
      dropped = true;
      continue;
    }
    moments.push({ atMs, caption: text });
  }
  moments.sort((a, b) => a.atMs - b.atMs);
  const reply: VideoReadReply = { suggestion: suggestion.reply, transcript: transcript.reply, seen: read.seen as VideoSeen, moments };
  return { reply, contactStripped: suggestion.contactStripped || transcript.contactHeard || captionStripped, outcome: dropped ? REPLY_OUTCOME.PARTLY_DROPPED : REPLY_OUTCOME.DONE };
}

// ---- CHAT_READ (listing-chat D4) --------------------------------------------------------------------------------

/** What the model is asked to return: one intent, and the fields that intent uses. Unused ones are null or empty. */
export const chatReadReplySchema = z
  .object({
    language: z.enum(Object.values(VOICE_LANGUAGE) as [string, ...string[]]),
    intent: z.enum(Object.values(CHAT_READ_INTENT) as [string, ...string[]]),
    fact: z.string().nullable(),
    answers: z.array(z.string()),
    field: z.string().nullable(),
    text: z.string().nullable(),
    features: z.array(z.string()),
    numbers: z.array(z.object({ kind: z.enum(VOICE_NUMBER_KINDS), amount: z.string(), unit: z.string().nullable() }).strict()),
    perSet: z.number().int().nullable(),
  })
  .strict();

/** A set bigger than this is no pack a product holds (the pack fact's own ceiling, `chatSetSchema`). */
const PACK_COUNT_MAX = 10_000;

/**
 * Per field against the closed sets the request sent, never repaired (ai-listing-assist D6): an answer outside the permitted set,
 * a fact not asked, a field not offered, text outside the save's limits and a number without digits are dropped, and a read
 * left with nothing becomes `NONE` (C4 Refused). A field's words lose any contact detail. Nothing here is saved by anyone.
 */
export function parseChatReadReply(raw: unknown, input: ChatReadInput | undefined): { reply: ChatReadReply; contactStripped: boolean; outcome: ReplyOutcome } {
  const shape = chatReadReplySchema.safeParse(raw);
  if (!shape.success) return { reply: { intent: CHAT_READ_INTENT.NONE, language: null }, contactStripped: false, outcome: REPLY_OUTCOME.DROPPED };
  const read = shape.data;
  const language = read.language as VoiceLanguage;
  let dropped = false;
  let contactStripped = false;
  const none = (): ChatReadReply => ({ intent: CHAT_READ_INTENT.NONE, language });
  const finish = (reply: ChatReadReply) => ({
    reply,
    contactStripped,
    outcome: reply.intent === CHAT_READ_INTENT.NONE && read.intent !== CHAT_READ_INTENT.NONE ? REPLY_OUTCOME.PARTLY_DROPPED : dropped ? REPLY_OUTCOME.PARTLY_DROPPED : REPLY_OUTCOME.DONE,
  });
  const strip = (value: string) => {
    const stripped = stripContacts(value);
    contactStripped ||= stripped.stripped;
    return stripped.text;
  };

  if (read.intent === CHAT_READ_INTENT.OFF_TOPIC) return finish({ intent: CHAT_READ_INTENT.OFF_TOPIC, language });
  if (read.intent === CHAT_READ_INTENT.NONE) return finish(none());

  if (read.intent === CHAT_READ_INTENT.ANSWER) {
    const asked = [input?.open, ...(input?.others ?? [])].find((question) => question && question.options.length > 0 && question.key === read.fact?.trim());
    if (!asked) return finish(none());
    const permitted = new Set(asked.options.map((option) => option.key));
    const named = [...new Set(read.answers.map((key) => key.trim()))];
    const answers = named.filter((key) => permitted.has(key));
    if (answers.length < named.length) dropped = true;
    return finish(answers.length > 0 ? { intent: CHAT_READ_INTENT.ANSWER, language, fact: asked.key, answers } : none());
  }

  if (read.intent === CHAT_READ_INTENT.FIELD) {
    const field = (read.field?.trim() ?? "") as ChatReadField;
    if (!CHAT_READ_FIELDS.includes(field) || !input?.fields.includes(field)) return finish(none());
    if (field === "keyFeatures") {
      const points = featuresField.safeParse(read.features.map(strip).filter((point) => point.trim() !== ""));
      return finish(points.success ? { intent: CHAT_READ_INTENT.FIELD, language, field, features: points.data } : none());
    }
    const text = (field === "name" ? nameField : descriptionField).safeParse(strip(read.text ?? ""));
    return finish(text.success ? { intent: CHAT_READ_INTENT.FIELD, language, field, text: text.data } : none());
  }

  const numbers: ChatReadNumber[] = [];
  for (const heard of read.numbers) {
    const amount = asciiDigits(heard.amount).replace(/[,\s]/g, "");
    const value = Number(amount);
    // Eight integer digits is past any price, stock or weight; a stock is a whole count.
    const shaped = heard.kind === "stock" ? /^\d{1,8}$/ : /^\d{1,8}(?:\.\d{1,3})?$/;
    const ok = shaped.test(amount) && (value > 0 || (heard.kind === "stock" && value === 0));
    if (!ok || numbers.some((n) => n.kind === heard.kind)) {
      dropped = true;
      continue;
    }
    numbers.push({ kind: heard.kind, amount, unit: heard.unit?.trim().slice(0, HEARD_UNIT_MAX) || null });
  }
  if (numbers.length === 0) return finish(none());
  // A set is a price said for several: with no price or MRP among the numbers there is nothing it can mean.
  const setSaid = read.perSet !== null && read.perSet >= 2 && read.perSet <= PACK_COUNT_MAX && numbers.some((n) => n.kind === "price" || n.kind === "mrp");
  if (read.perSet !== null && !setSaid) dropped = dropped || read.perSet >= 2;
  return finish({ intent: CHAT_READ_INTENT.NUMBERS, language, numbers, perSet: setSaid ? { count: read.perSet! } : null });
}
