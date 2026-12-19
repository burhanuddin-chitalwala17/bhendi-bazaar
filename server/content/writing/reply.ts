import { z } from "zod";
import {
  KEY_FEATURE_MAX,
  KEY_FEATURES_MAX,
  PRODUCT_DESCRIPTION_MAX,
  PRODUCT_NAME_MAX,
  PRODUCT_NAME_MIN,
} from "@server/catalog/product-text-limits";
import { stripContacts } from "@server/content/writing/contact-stripper";
import type { AnswerReadReply, BulkGroupReply, ListingSuggestField, ListingSuggestion } from "@server/content/writing/writing.types";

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
