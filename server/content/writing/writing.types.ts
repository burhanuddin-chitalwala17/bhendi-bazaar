/**
 * The writing port (ai-listing-assist trd D1; ADR-0089): everything a caller says to a text model and
 * hears back, in our own words. No provider's field name appears here, and a caller never names a
 * model or a provider — it names a purpose.
 */

/** What a piece of writing is for. Later parts add their own purposes in their own units. */
export const WRITING_PURPOSE = {
  /** One product's name, description, key features and category, from its photos and notes. */
  LISTING_SUGGEST: "listing_suggest",
  /** Every photo of a batch, sorted into products in one call (bulk-photo-drop D3). */
  BULK_GROUP: "bulk_group",
  /** One drafted product's suggestion, made in the background for a batch: `LISTING_SUGGEST`'s reply on the Flex tier (bulk-photo-drop D5). */
  BULK_SUGGEST: "bulk_suggest",
  /** A shop's typed "Other" read as one of a fact's permitted answers, for a card asked across a batch (bulk-photo-drop D7). */
  ANSWER_READ: "answer_read",
  /** A shop's spoken note written out as text, from one recording at the standard tier (voice-input D4). */
  VOICE_TRANSCRIBE: "voice_transcribe",
  /** What a shop typed in a product's chat, read as an answer, a field, numbers, off topic or nothing; counted in money, never as a product (listing-chat D4). */
  CHAT_READ: "chat_read",
  /** One product's suggestion, the words spoken and its clearest moments, read from a short video and the photos already on it, at the half-price tier (video-input D4). */
  VIDEO_READ: "video_read",
} as const;
export type WritingPurpose = (typeof WRITING_PURPOSE)[keyof typeof WRITING_PURPOSE];

/** The provider's service tier, which sets the price and the latency. Flex is half price and best effort (bulk-photo-drop Q4). */
export const WRITING_TIER = { STANDARD: "standard", FLEX: "flex" } as const;
export type WritingTier = (typeof WRITING_TIER)[keyof typeof WRITING_TIER];

/** How finely a photo is read; billing follows this, not the pixels (programme Q32). */
export const MEDIA_RESOLUTION = { MEDIUM: "medium", LOW: "low" } as const;
export type MediaResolution = (typeof MEDIA_RESOLUTION)[keyof typeof MEDIA_RESOLUTION];

/**
 * How a call can end without a reply, classified by the adapter (trd D3). Only UNAVAILABLE moves to
 * the next model; a refusal is never routed around (ADR-0076 D4).
 */
export const WRITING_FAILURE = {
  /** Network, 5xx, rate limit, no credentials: another model may answer. */
  UNAVAILABLE: "UNAVAILABLE",
  /** The provider's safety check refused the prompt or the answer. */
  REFUSED: "REFUSED",
  /** An answer came back that is not the purpose's reply, or ran out of tokens. */
  BAD_OUTPUT: "BAD_OUTPUT",
  /** Sent, then stopped waiting (timeout or abort): may have been billed, so never passed on (trd D8). */
  UNCERTAIN: "UNCERTAIN",
} as const;
export type WritingFailureKind = (typeof WRITING_FAILURE)[keyof typeof WRITING_FAILURE];

/** A classified failure. `detail` is for the log, never for a person. */
export class WritingFailure extends Error {
  constructor(
    readonly kind: WritingFailureKind,
    readonly detail: string,
    /** What the provider reported it billed, when it answered at all (a refusal, a reply cut short). */
    readonly usage: WritingUsage | null = null,
  ) {
    super(`${kind}: ${detail}`);
    this.name = "WritingFailure";
  }
}

/** A photo as it is sent: already read through catalog's surface, chosen by the server. */
export interface WritingImage {
  bytes: Buffer;
  mimeType: string;
}

/** Token counts a provider reports; thinking is billed as output (INTEGRATIONS). */
export interface WritingUsage {
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
}

/** The shop's own text, which only ever reaches a model inside its labelled data part (trd D7). */
export interface ListingSuggestInput {
  notes: string;
  /** Leaf categories as the prompt lists them and the parser checks them. */
  categories: ReadonlyArray<{ id: string; path: string }>;
  /** `ANSWER_READ` only: the fact the typed text answers, in the shop's words; the closed list is then `categories` (key and label). */
  fact?: string;
  /** `CHAT_READ` only: the questions the message may answer and the fields it may change; the parser checks the reply against exactly these (listing-chat D4). */
  chat?: ChatReadInput;
}

/** What a caller asks for (trd D1). */
export interface WritingRequest {
  purpose: WritingPurpose;
  orgId: string;
  /** Opaque to content (`product:<id>`); no foreign key (ADR-0089 D3). */
  subjectKey: string;
  /** Numbered by server code, never by a request (trd D12). */
  attempt: number;
  input: ListingSuggestInput;
  /** Library images the server chose for this subject; never named by a request (Q35). */
  imageAssetIds: string[];
  /** The purpose's own tier unless a caller falls back to another tier (bulk-photo-drop D3). */
  tier?: WritingTier;
  /** `VOICE_TRANSCRIBE` only: the recording, sent as it is (voice-input D4). */
  audio?: WritingAudio;
  /** `VOICE_TRANSCRIBE` only: what the call's idempotency key is made of, never the audio itself (voice-input D4). */
  keyInputs?: readonly string[];
  /** `VIDEO_READ` only: the reading copy of the video, sent inline (video-input D4). */
  video?: WritingVideo;
  /** `CHAT_READ` only: the caller's own idempotency key, so a seen ask replays whatever its text (listing-chat D4); other purposes ignore it. */
  idempotencyKey?: string;
}

/** A video as it is sent: the small reading copy the worker made, never the original. `durationMs` is the probed length, which a moment is checked against. */
export interface WritingVideo {
  bytes: Buffer;
  mimeType: string;
  durationMs: number;
}

/** A recording as it is sent, read through content's private store by the caller. */
export interface WritingAudio {
  bytes: Buffer;
  mimeType: string;
}

/** The parsed, stripped `LISTING_SUGGEST` reply; a field absent here was dropped (trd D6). */
export interface ListingSuggestion {
  name?: string;
  description?: string;
  keyFeatures?: string[];
  categoryId?: string;
}

/** A stored reply's suggestion: a video read keeps it under `suggestion` beside the words (video-input D4); every other purpose's reply is the suggestion itself. */
export function suggestionOf(reply: unknown): ListingSuggestion {
  const held = (reply as { suggestion?: unknown } | null) ?? {};
  return ((held.suggestion ?? held) as ListingSuggestion | null) ?? {};
}

export const LISTING_SUGGEST_FIELDS = ["name", "description", "keyFeatures", "categoryId"] as const;
export type ListingSuggestField = (typeof LISTING_SUGGEST_FIELDS)[number];

/** One proposed product in a `BULK_GROUP` reply: photo numbers are 1-based, in the order the photos were sent. */
export interface BulkGroupReplyGroup {
  photos: number[];
  label: string;
  /** Set only when the photos show one design in two or more colours. */
  familyKey: string | null;
  colours: Record<number, string>;
}

/** The parsed `BULK_GROUP` reply: every photo number from 1 to N is in exactly one place (bulk-photo-drop D3). */
export interface BulkGroupReply {
  groups: BulkGroupReplyGroup[];
  notSure: number[];
}

/** The parsed `ANSWER_READ` reply: the permitted answers the text names, none when it fits none (bulk-photo-drop D7). */
export interface AnswerReadReply {
  keys: string[];
}

/** The languages a note or a chat can be in: listing-chat D4's closed set, held here because content imports no other domain. */
export const VOICE_LANGUAGE = { EN: "EN", HI: "HI", GU: "GU", UR: "UR", HINGLISH: "HINGLISH" } as const;
export type VoiceLanguage = (typeof VOICE_LANGUAGE)[keyof typeof VOICE_LANGUAGE];

/** What the model made of the recording: speech, speech not all made out, nothing said, or only noise. */
export const VOICE_HEARD = { SPEECH: "SPEECH", PARTIAL: "PARTIAL", NOTHING: "NOTHING", NOISE: "NOISE" } as const;
export type VoiceHeard = (typeof VOICE_HEARD)[keyof typeof VOICE_HEARD];

export const VOICE_NUMBER_KINDS = ["price", "mrp", "stock", "weight"] as const;

/** A number heard, as digits; `perSet` when the shop said it for a set ("for 3"). */
export interface VoiceHeardNumber {
  kind: (typeof VOICE_NUMBER_KINDS)[number];
  amount: string;
  unit: string | null;
  perSet: number | null;
}

/**
 * The parsed `VOICE_TRANSCRIBE` reply (voice-input D4). `text` is what was said, in the language and script spoken, marked and
 * never stripped (Q13): it goes back only to the shop's own box. `contactHeard` is that mark.
 */
export interface VoiceTranscribeReply {
  text: string;
  language: VoiceLanguage;
  heard: VoiceHeard;
  numbers: VoiceHeardNumber[];
  contactHeard: boolean;
}

// ---- VIDEO_READ (video-input D4) ---------------------------------------------------------------------------------

/** What the model saw of the video: the product clearly, too dark to make out, or no product shown clearly. */
import { VIDEO_SEEN, type VideoSeen } from "@server/content/video/video.constants";
export { VIDEO_SEEN, type VideoSeen };

/** A moment the model named, as milliseconds from the start, and what it shows. */
export interface VideoMoment {
  atMs: number;
  caption: string;
}

/**
 * The parsed `VIDEO_READ` reply: the suggestion (contacts stripped), the words spoken (marked, never stripped, ADR-0089 decision 4's
 * exception for a shop's own words), what was seen and up to four moments inside the video.
 */
export interface VideoReadReply {
  suggestion: ListingSuggestion;
  transcript: VoiceTranscribeReply;
  seen: VideoSeen;
  moments: VideoMoment[];
}

// ---- CHAT_READ (listing-chat D4) --------------------------------------------------------------------------------

/** What one typed message may be: an answer, a change to a field, numbers, a question about anything else, or nothing we can match. */
export const CHAT_READ_INTENT = { ANSWER: "ANSWER", FIELD: "FIELD", NUMBERS: "NUMBERS", OFF_TOPIC: "OFF_TOPIC", NONE: "NONE" } as const;
export type ChatReadIntent = (typeof CHAT_READ_INTENT)[keyof typeof CHAT_READ_INTENT];

/** The fields a typed message may change by text. */
export const CHAT_READ_FIELDS = ["name", "description", "keyFeatures"] as const;
export type ChatReadField = (typeof CHAT_READ_FIELDS)[number];

/** A question the message may answer, with the closed list of answers it permits. */
export interface ChatReadQuestion {
  key: string;
  label: string;
  options: ReadonlyArray<{ key: string; label: string }>;
}

export interface ChatReadInput {
  /** The card the shop has open: its answer is preferred. */
  open: ChatReadQuestion | null;
  others: readonly ChatReadQuestion[];
  fields: readonly ChatReadField[];
}

/** A number said, as digits; the unit as said ("kg", "g"), or null. */
export interface ChatReadNumber {
  kind: (typeof VOICE_NUMBER_KINDS)[number];
  amount: string;
  unit: string | null;
}

/**
 * The parsed `CHAT_READ` reply, as the ledger stores it and listing's `chat-origin` reads it: an `ANSWER` names a fact and the
 * permitted answers read, a `NUMBERS` carries `perSet.count` when the shop said a set. `language` is null only when the reply
 * was not of the asked shape. Nothing here is saved: the shop confirms first.
 */
export interface ChatReadReply {
  intent: ChatReadIntent;
  language: VoiceLanguage | null;
  fact?: string;
  answers?: string[];
  field?: ChatReadField;
  text?: string;
  features?: string[];
  numbers?: ChatReadNumber[];
  perSet?: { count: number } | null;
}

/** Any purpose's parsed reply, as the ledger stores it. */
export type WritingReply = ListingSuggestion | BulkGroupReply | AnswerReadReply | VoiceTranscribeReply | ChatReadReply | VideoReadReply;

/** What a settled call gives back. */
export interface WritingResult<R = ListingSuggestion> {
  writingId: string;
  reply: R;
  droppedFields: ListingSuggestField[];
  contactStripped: boolean;
  costPaise: number;
  /** True when the row was already settled and nothing was called (trd D2). */
  replayed: boolean;
}
