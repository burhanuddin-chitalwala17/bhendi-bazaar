import type { ZodType } from "zod";
import { WRITING_PURPOSE, type ListingSuggestField, type WritingPurpose, type WritingReply, type WritingRequest } from "@server/content/writing/writing.types";
import { PURPOSES } from "@server/content/writing/registry";
import {
  answerReadReplySchema,
  bulkGroupReplySchema,
  chatReadReplySchema,
  listingSuggestReplySchema,
  parseAnswerReadReply,
  parseBulkGroupReply,
  parseChatReadReply,
  parseListingSuggestReply,
  parseVideoReadReply,
  parseVoiceTranscribeReply,
  videoReadReplySchema,
  voiceTranscribeReplySchema,
  type ReplyOutcome,
} from "@server/content/writing/reply";

/** What a purpose asks the model for and how its answer is checked: the port's one switch on purpose. */
export interface Codec {
  schema: ZodType;
  parse(raw: unknown, request: WritingRequest): { reply: WritingReply; droppedFields: ListingSuggestField[]; contactStripped: boolean; outcome: ReplyOutcome };
}

const LISTING_SUGGEST_CODEC: Codec = {
  schema: listingSuggestReplySchema,
  parse: (raw, request) => parseListingSuggestReply(raw, new Set(request.input.categories.map((c) => c.id))),
};

export const CODECS: Record<WritingPurpose, Codec> = {
  [WRITING_PURPOSE.LISTING_SUGGEST]: LISTING_SUGGEST_CODEC,
  // The same reply as the form's: a batch's suggestion is applied by the same statement.
  [WRITING_PURPOSE.BULK_SUGGEST]: LISTING_SUGGEST_CODEC,
  // The closed list travels as `categories` (key as id, label as path): one place a prompt lists and a parser checks (bulk-photo-drop D7).
  [WRITING_PURPOSE.ANSWER_READ]: {
    schema: answerReadReplySchema,
    parse: (raw, request) => {
      const parsed = parseAnswerReadReply(raw, new Set(request.input.categories.map((c) => c.id)));
      return { reply: parsed.reply, droppedFields: [], contactStripped: false, outcome: parsed.outcome };
    },
  },
  // voice-input D4: the words are marked, not stripped, when the purpose declares it (Q13); the ledger's flag is the mark.
  [WRITING_PURPOSE.VOICE_TRANSCRIBE]: {
    schema: voiceTranscribeReplySchema,
    parse: (raw) => {
      const parsed = parseVoiceTranscribeReply(raw, { strip: PURPOSES[WRITING_PURPOSE.VOICE_TRANSCRIBE].stripContacts !== false });
      return { reply: parsed.reply, droppedFields: [], contactStripped: parsed.contactHeard, outcome: parsed.outcome };
    },
  },
  // video-input D4: the suggestion is checked against the live leaf categories and stripped; the words are marked (the shop's own); a moment outside the video is dropped.
  [WRITING_PURPOSE.VIDEO_READ]: {
    schema: videoReadReplySchema,
    parse: (raw, request) => {
      const parsed = parseVideoReadReply(raw, new Set(request.input.categories.map((c) => c.id)), request.video?.durationMs ?? 0);
      return { reply: parsed.reply, droppedFields: [], contactStripped: parsed.contactStripped, outcome: parsed.outcome };
    },
  },
  // listing-chat D4: checked against the questions and fields the request sent; a field's text is stripped of contacts.
  [WRITING_PURPOSE.CHAT_READ]: {
    schema: chatReadReplySchema,
    parse: (raw, request) => {
      const parsed = parseChatReadReply(raw, request.input.chat);
      return { reply: parsed.reply, droppedFields: [], contactStripped: parsed.contactStripped, outcome: parsed.outcome };
    },
  },
  [WRITING_PURPOSE.BULK_GROUP]: {
    schema: bulkGroupReplySchema,
    parse: (raw, request) => {
      const parsed = parseBulkGroupReply(raw, request.imageAssetIds.length);
      return { reply: parsed.reply, droppedFields: [], contactStripped: parsed.contactStripped, outcome: parsed.outcome };
    },
  },
};
