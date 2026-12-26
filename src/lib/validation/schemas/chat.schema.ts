import { z } from "zod";

import { CHAT_SET_KIND, CHAT_SWITCH, CHAT_TEXT_MAX } from "@server/listing/chat/chat.types";
import { KEY_FEATURE_MAX, KEY_FEATURES_MAX, PRODUCT_DESCRIPTION_MAX, PRODUCT_NAME_MAX, PRODUCT_NAME_MIN } from "@server/catalog/product-text-limits";
import { rupeeAmount } from "./common.schemas";
import { STOCK_MAX, teamReasonField } from "./product.schema";
import { marketplaceField } from "./sell-places.schema";

const messageId = z.string().trim().min(1).max(64);

/** `GET …/chat?before=<id>` or `?after=<id>`: a page beside a message the device holds; neither is the latest page (R15). */
export const chatPageQuerySchema = z
  .object({ before: messageId.optional(), after: messageId.optional(), fresh: z.literal("1").optional() })
  .strict()
  .refine((q) => !(q.before && q.after), { message: "Ask for earlier or newer messages, not both" })
  .refine((q) => !(q.fresh && (q.before || q.after)), { message: "A fresh open is the first page" });

/** `POST …/chat/switch`: where the shop went and the fact key open at that moment (R17, D11). */
export const chatSwitchSchema = z
  .object({
    to: z.enum([CHAT_SWITCH.TO_FORM, CHAT_SWITCH.TO_CHAT]),
    question: z.string().trim().min(1).max(64).nullable().default(null),
  })
  .strict();

const key = z.string().trim().min(1).max(64);
const askId = z.string().trim().min(1).max(64);

/** An answer as the card holds it; whether it is one this question permits is the server's check against the type (D3). */
const answerValue = z.union([z.string().trim().min(1).max(200), z.number().finite(), z.boolean()]);

const fields = z
  .object({
    name: z.string().trim().min(PRODUCT_NAME_MIN).max(PRODUCT_NAME_MAX).optional(),
    description: z.string().trim().min(1).max(PRODUCT_DESCRIPTION_MAX).optional(),
    keyFeatures: z.array(z.string().trim().min(1).max(KEY_FEATURE_MAX)).max(KEY_FEATURES_MAX).optional(),
    categoryId: key.optional(),
  })
  .strict();

const numbers = z
  .object({
    price: rupeeAmount("Price").optional(),
    mrp: rupeeAmount("MRP").optional(),
    weightGrams: z.number().finite().positive().max(1_000_000).optional(),
    stock: z
      .array(
        z.object({
          orgAddressId: key,
          quantity: z.number().int("Stock must be a whole number").min(0).max(STOCK_MAX),
          seenQuantity: z.number().int().min(0).optional(),
        }).strict(),
      )
      .max(50)
      .refine((rows) => new Set(rows.map((r) => r.orgAddressId)).size === rows.length, { message: "Each location may appear only once" })
      .optional(),
    packQuantity: z.number().int().min(1).max(10_000).optional(),
    askId: askId.optional(),
    confirmUnusual: z.boolean().optional(),
  })
  .strict();

const setFields = {
  setId: z.string().trim().min(8).max(64),
  setKind: z.enum([CHAT_SET_KIND.ANSWERS, CHAT_SET_KIND.NUMBERS, CHAT_SET_KIND.COPY]),
  seenVersion: z.number().int().min(0),
  answers: z.record(key, answerValue).refine((a) => Object.keys(a).length <= 40, { message: "Too many answers in one set" }).optional(),
  sources: z.record(key, z.object({ askId }).strict()).optional(),
  fields: fields.optional(),
  numbers: numbers.optional(),
  fromProductId: key.optional(),
  keys: z.array(key).max(60).optional(),
  /** "Save and send to {marketplace}" on a product on sale (sale-preview D6): the one marketplace named; the route sends after the set saved. */
  sendTo: marketplaceField.optional(),
};

type SetShape = { setKind: string; sendTo?: string; answers?: object; fields?: object; numbers?: object; fromProductId?: string; keys?: string[]; sources?: object };

/** Each kind carries what it is for and nothing else: a numbers set cannot smuggle an answer, a copy names a source and no values (D3, D6, D7). */
function kindIsConsistent(set: SetShape): boolean {
  const has = (v: object | undefined) => v !== undefined && Object.keys(v).length > 0;
  if (set.setKind === CHAT_SET_KIND.ANSWERS) return (has(set.answers) || has(set.fields)) && !set.numbers && !set.fromProductId && !set.keys;
  // Only answers are sent to a marketplace: a numbers or copy set never names one (sale-preview D6).
  if (set.sendTo) return false;
  if (set.setKind === CHAT_SET_KIND.NUMBERS) return has(set.numbers) && !set.answers && !set.fields && !set.sources && !set.fromProductId && !set.keys;
  return !!set.fromProductId && !set.answers && !set.fields && !set.numbers && !set.sources;
}
const KIND_MESSAGE = { message: "A set carries what its kind is for: answers or fields, numbers, or a source to copy from" };

/** `POST …/chat/sets`: one set of answers, numbers or copied answers, sent once with a device-made `setId` (D3). `.strict()`: origin, money in paise and every server-owned field are refused. */
export const chatSetSchema = z.object(setFields).strict().refine(kindIsConsistent, KIND_MESSAGE);

/** The team's twin: the same set plus the reason the shop will read (product-form D11). */
export const teamChatSetSchema = z.object({ ...setFields, reason: teamReasonField }).strict().refine(kindIsConsistent, KIND_MESSAGE);

/** `POST …/chat/undo`: the `SAVED_SET` message to undo and the version the device holds (D3). */
export const chatUndoSchema = z.object({ messageId: messageId, seenVersion: z.number().int().min(0) }).strict();
export const teamChatUndoSchema = z.object({ messageId: messageId, seenVersion: z.number().int().min(0), reason: teamReasonField }).strict();

/** `GET …/chat/copy-preview?from=<id>` (D6). */
export const chatCopyPreviewQuerySchema = z.object({ from: key }).strict();

/** `POST …/chat/read`: one typed message and the device's id for this ask; the open card's fact key when one is open (D4). */
export const chatReadSchema = z
  .object({
    askId,
    text: z.string().trim().min(1, "Type something first.").max(CHAT_TEXT_MAX, "Keep it shorter."),
    factKey: key.nullable().optional(),
    /** One typed message across its tries: a retry after a failed read keeps it, so the shop's words are recorded once. */
    messageKey: askId.optional(),
  })
  .strict();
