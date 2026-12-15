import { z } from "zod";
import {
  KEY_FEATURE_MAX,
  KEY_FEATURES_MAX,
  PRODUCT_DESCRIPTION_MAX,
  PRODUCT_NAME_MAX,
  PRODUCT_NAME_MIN,
} from "@server/catalog/product-text-limits";
import { stripContacts } from "@server/content/writing/contact-stripper";
import type { ListingSuggestField, ListingSuggestion } from "@server/content/writing/writing.types";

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
 * need, so it is dropped; whether `additionalProperties: false` is accepted awaits the live call (INTEGRATIONS).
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
