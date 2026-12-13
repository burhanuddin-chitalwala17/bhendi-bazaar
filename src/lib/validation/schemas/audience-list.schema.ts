import { z } from "zod";

import { listFilterSchema, MAX_PICKED } from "@server/audience/contact-list.types";
import { AUDIENCE_CHIP } from "@server/audience/audience-view.types";

export const LIST_NAME_MESSAGE = "Name the list.";

const name = z.string().trim().min(1, LIST_NAME_MESSAGE).max(80);

/** The ticked contacts, or every one under the page's chip and search, resolved on the server (audience D4). */
export const listSelectionSchema = z.union([
  z.object({ contactIds: z.array(z.string().min(1).max(64)).min(1).max(MAX_PICKED) }).strict(),
  z.object({ chip: z.enum(Object.values(AUDIENCE_CHIP) as [string, ...string[]]), q: z.string().trim().max(80).optional() }).strict(),
]);

/** New list (audience R5): by filter (Q17) or from a selection (Q21). Names its kind by its shape. */
export const createListSchema = z.union([
  z.object({ name, filter: listFilterSchema }).strict(),
  z.object({ name, selection: listSelectionSchema }).strict(),
]);
export type CreateListInput = z.infer<typeof createListSchema>;

/** The editor's form: name only, its conditions held beside it. */
export const listNameSchema = z.object({ name }).strict();
export type ListNameInput = z.infer<typeof listNameSchema>;

export const countListSchema = z.object({ filter: listFilterSchema }).strict();
export const addToListSchema = z.object({ selection: listSelectionSchema }).strict();
