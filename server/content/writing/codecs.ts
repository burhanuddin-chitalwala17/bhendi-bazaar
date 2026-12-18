import type { ZodType } from "zod";
import { WRITING_PURPOSE, type ListingSuggestField, type WritingPurpose, type WritingReply, type WritingRequest } from "@server/content/writing/writing.types";
import {
  bulkGroupReplySchema,
  listingSuggestReplySchema,
  parseBulkGroupReply,
  parseListingSuggestReply,
  type ReplyOutcome,
} from "@server/content/writing/reply";

/** What a purpose asks the model for and how its answer is checked: the port's one switch on purpose. */
export interface Codec {
  schema: ZodType;
  parse(raw: unknown, request: WritingRequest): { reply: WritingReply; droppedFields: ListingSuggestField[]; contactStripped: boolean; outcome: ReplyOutcome };
}

export const CODECS: Record<WritingPurpose, Codec> = {
  [WRITING_PURPOSE.LISTING_SUGGEST]: {
    schema: listingSuggestReplySchema,
    parse: (raw, request) => parseListingSuggestReply(raw, new Set(request.input.categories.map((c) => c.id))),
  },
  [WRITING_PURPOSE.BULK_GROUP]: {
    schema: bulkGroupReplySchema,
    parse: (raw, request) => {
      const parsed = parseBulkGroupReply(raw, request.imageAssetIds.length);
      return { reply: parsed.reply, droppedFields: [], contactStripped: parsed.contactStripped, outcome: parsed.outcome };
    },
  },
};
