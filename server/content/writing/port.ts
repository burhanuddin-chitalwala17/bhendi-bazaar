import { createHash } from "node:crypto";
import { WritingState, type Prisma } from "@prisma/client";
import { mediaAssetService } from "@server/catalog/media-asset.service";
import { writingRepository, type WritingRow } from "@server/content/writing.repository";
import { rateFor } from "@server/content/generation/exchange-rate";
import { WRITING_ADAPTERS } from "@server/content/writing/adapters";
import { LISTING_SUGGEST_PLATFORM_MAX_CHARS, promptFor, type WritingPrompt } from "@server/content/writing/prompts";
import { CODECS } from "@server/content/writing/codecs";
import { replyJsonSchema, REPLY_OUTCOME } from "@server/content/writing/reply";
import { PURPOSES, priceFor, writingModelById, type WritingModel } from "@server/content/writing/registry";
import { aiSettings } from "@server/content/ai-settings";
import { tokenPriceMicroUsd, writingPaise } from "@server/content/writing/pricing";
import {
  WRITING_FAILURE,
  WritingFailure,
  type AnswerReadReply,
  type BulkGroupReply,
  type ChatReadReply,
  type VideoReadReply,
  type VoiceTranscribeReply,
  type WritingImage,
  type WritingReply,
  type WritingRequest,
  type WritingResult,
  type WritingTier,
  type WritingUsage,
} from "@server/content/writing/writing.types";

/**
 * The writing port (ai-listing-assist trd D1–D4; ADR-0089). A caller names a purpose and never a
 * model. Three steps, so the reservation can sit inside the caller's transaction under the spend
 * guard's lock (trd D9, D12): `prepare` before any transaction (it reads photos and may fetch the
 * day's rate), `reserve` inside it, `run` after it, outside any transaction.
 */

/** The server's own limit on one call; the request's signal may stop it sooner (trd D8). */
export const WRITING_CALL_TIMEOUT_MS = 10_000;

/** Why a call was refused before it was made. */
export const NO_RATE = "NO_RATE";

/** The platform part counted as tokens at three characters each, a ceiling for English (trd D4). */
const CHARS_PER_PROMPT_TOKEN = 3;

export interface PreparedWriting {
  request: WritingRequest;
  /** The tier this call is billed at: the request's own, else the purpose's (bulk-photo-drop D3). */
  tier: WritingTier;
  idempotencyKey: string;
  prompt: WritingPrompt;
  images: WritingImage[];
  /** Configured models in the order they are tried; the first is the one reserved for. */
  models: WritingModel[];
  reservedPaise: number;
  paisePerUsd: number;
  rateDay: Date;
  /** The call's start, which picks the price row (H9). */
  at: Date;
}

/** Subject, purpose, attempt and a hash of what is sent: the same ask replays, a new one is new (trd D2). */
export function idempotencyKeyFor(request: WritingRequest): string {
  // A recording is not hashed: its note was reserved before any audio existed, so the caller names what the key is made of (voice-input D4).
  if (request.keyInputs && PURPOSES[request.purpose].reservedAtCreate) {
    const named = createHash("sha256").update(JSON.stringify(request.keyInputs)).digest("hex").slice(0, 32);
    return `${request.subjectKey}:${request.purpose}:${request.attempt}:${named}`;
  }
  // A device's ask id is the key of a chat read, whatever the text: a resent ask replays and is never charged twice (listing-chat D4).
  if (request.idempotencyKey && PURPOSES[request.purpose].keyedByCaller) return request.idempotencyKey;
  const inputs = createHash("sha256")
    // The tier is an input: a fallback at the standard tier is its own call under its own key (bulk-photo-drop D3).
    .update(JSON.stringify([request.input.notes, request.input.categories.map((c) => c.id), request.imageAssetIds, request.tier ?? PURPOSES[request.purpose].tier, ...(request.input.fact ? [request.input.fact] : [])]))
    .digest("hex")
    .slice(0, 32);
  return `${request.subjectKey}:${request.purpose}:${request.attempt}:${inputs}`;
}

/** The most input one call can send, in tokens, priced before it is made (trd D4). */
export function worstInputTokens(prompt: WritingPrompt, photos: number, tokensPerPhoto: number): number {
  // The shop's part at one token per character: a ceiling for Indian scripts.
  return Math.ceil(prompt.platform.length / CHARS_PER_PROMPT_TOKEN) + prompt.shopData.length + photos * tokensPerPhoto;
}

/** What a request's input would cost the model in tokens at the port's ceiling, so a caller can hold its input to a budget before asking (listing-chat D4). */
export function inputTokensOf(request: WritingRequest): number {
  return worstInputTokens(promptFor(request), request.imageAssetIds.length, PURPOSES[request.purpose].tokensPerPhoto);
}

function configuredModels(request: WritingRequest, tier: WritingTier): WritingModel[] {
  return aiSettings().writingModels[request.purpose]
    .map((id) => writingModelById(id))
    .filter((model): model is WritingModel => !!model && model.tiers.includes(tier) && WRITING_ADAPTERS[model.adapter].isConfigured());
}

async function prepare(request: WritingRequest, at: Date = new Date()): Promise<PreparedWriting> {
  const spec = PURPOSES[request.purpose];
  if (request.imageAssetIds.length > spec.maxPhotos) throw new Error(`At most ${spec.maxPhotos} photos per call`);
  const tier = request.tier ?? spec.tier;
  const prompt = promptFor(request);
  if (prompt.platform.length > LISTING_SUGGEST_PLATFORM_MAX_CHARS) throw new Error("Prompt passes its budget");
  const models = configuredModels(request, tier);
  if (models.length === 0) throw new WritingFailure(WRITING_FAILURE.UNAVAILABLE, "no model configured");
  const rate = await rateFor(at);
  if (!rate) throw new WritingFailure(WRITING_FAILURE.UNAVAILABLE, NO_RATE);

  const worst = { inputTokens: worstInputTokens(prompt, request.imageAssetIds.length, spec.tokensPerPhoto) + (request.audio ? (spec.maxAudioTokens ?? 0) : 0) + (request.video ? (spec.maxVideoTokens ?? 0) : 0), outputTokens: spec.maxOutputTokens, thinkingTokens: 0 };
  const reservedPaise = Math.max(...models.map((model) => writingPaise(tokenPriceMicroUsd(priceFor(model, tier), worst, at), rate.paisePerUsd)));
  const images = await Promise.all(
    request.imageAssetIds.map(async (id) => {
      const read = await mediaAssetService.readImageForModel(id);
      return { bytes: read.bytes, mimeType: read.mimeType ?? "image/jpeg" };
    }),
  );
  return { request, tier, idempotencyKey: idempotencyKeyFor(request), prompt, images, models, reservedPaise, paisePerUsd: rate.paisePerUsd, rateDay: rate.day, at };
}

/** The RESERVED row, inside the caller's transaction when it holds the guard's lock. */
async function reserve(prepared: PreparedWriting, tx?: Prisma.TransactionClient): Promise<Reserved> {
  const { request } = prepared;
  return await writingRepository.reserve(
    {
      idempotencyKey: prepared.idempotencyKey,
      purpose: request.purpose,
      orgId: request.orgId,
      subjectKey: request.subjectKey,
      attempt: request.attempt,
      modelId: prepared.models[0]!.id,
      tier: prepared.tier,
      promptVersion: prepared.prompt.version,
      reservedPaise: prepared.reservedPaise,
      rateDay: prepared.rateDay,
    },
    tx,
  );
}

const SETTLED: WritingState[] = [WritingState.DONE, WritingState.PARTLY_DROPPED, WritingState.DROPPED];

/** What a row that cannot be called again says to a caller who finds it. */
const ENDED_AS: Record<WritingState, WritingFailure["kind"]> = {
  [WritingState.RESERVED]: WRITING_FAILURE.UNCERTAIN,
  [WritingState.UNKNOWN]: WRITING_FAILURE.UNCERTAIN,
  [WritingState.REFUSED]: WRITING_FAILURE.REFUSED,
  [WritingState.FAILED]: WRITING_FAILURE.BAD_OUTPUT,
  [WritingState.DONE]: WRITING_FAILURE.BAD_OUTPUT,
  [WritingState.PARTLY_DROPPED]: WRITING_FAILURE.BAD_OUTPUT,
  [WritingState.DROPPED]: WRITING_FAILURE.BAD_OUTPUT,
};

/** A reservation, and whether this call made it. */
export interface Reserved {
  row: WritingRow;
  created: boolean;
}

export type { WritingRow };

function replayOf(row: WritingRow): WritingResult<WritingReply> {
  return {
    writingId: row.id,
    reply: row.reply ?? {},
    droppedFields: row.droppedFields,
    contactStripped: row.contactStripped,
    costPaise: row.costPaise ?? row.reservedPaise,
    replayed: true,
  };
}

/**
 * Call the purpose's models in order, falling through only on UNAVAILABLE, and settle the row. A
 * settled row replays without a call. Throws a `WritingFailure` once the row records it.
 */
async function execute(prepared: PreparedWriting, reserved: Reserved, signal: AbortSignal): Promise<WritingResult<WritingReply>> {
  const { row } = reserved;
  if (SETTLED.includes(row.state)) return replayOf(row);
  // Only the call that made the row calls the model: a double tap finds it RESERVED and waits for nothing.
  // A purpose reserved at create (a voice note) is claimed by its own lease, so the row's finder may call it (voice-input D4).
  const reservedAhead = PURPOSES[prepared.request.purpose].reservedAtCreate === true;
  if ((!reserved.created && !reservedAhead) || row.state !== WritingState.RESERVED) throw new WritingFailure(ENDED_AS[row.state], `row is ${row.state}`);

  const spec = PURPOSES[prepared.request.purpose];
  const codec = CODECS[prepared.request.purpose];
  const started = Date.now();
  const deadlineMs = spec.timeoutMs?.[prepared.tier] ?? WRITING_CALL_TIMEOUT_MS;
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(deadlineMs)]);
  const cost = (usage: WritingUsage, model: WritingModel) => {
    const costMicroUsd = tokenPriceMicroUsd(priceFor(model, prepared.tier), usage, prepared.at);
    return { costMicroUsd, costPaise: writingPaise(costMicroUsd, prepared.paisePerUsd) };
  };

  let failure: WritingFailure = new WritingFailure(WRITING_FAILURE.UNAVAILABLE, "no model answered");
  let failedModel = prepared.models[0]!;
  for (const model of prepared.models) {
    try {
      const answer = await WRITING_ADAPTERS[model.adapter].call(
        model,
        {
          instructions: prepared.prompt.platform,
          data: prepared.prompt.shopData,
          images: prepared.images,
          audio: prepared.request.audio,
          video: prepared.request.video,
          responseSchema: replyJsonSchema(codec.schema),
          maxOutputTokens: spec.maxOutputTokens,
          mediaResolution: spec.mediaResolution,
          tier: prepared.tier,
          numberImages: spec.numberedPhotos,
          deadlineMs: spec.timeoutMs?.[prepared.tier],
        },
        deadline,
      );
      const parsed = codec.parse(answer.json, prepared.request);
      const priced = cost(answer.usage, model);
      if (priced.costPaise > row.reservedPaise) {
        console.error(`[writing] ${row.id} cost ${priced.costPaise} paise, above its reservation of ${row.reservedPaise}`);
      }
      const state = { [REPLY_OUTCOME.DONE]: WritingState.DONE, [REPLY_OUTCOME.PARTLY_DROPPED]: WritingState.PARTLY_DROPPED, [REPLY_OUTCOME.DROPPED]: WritingState.DROPPED }[parsed.outcome];
      const settled = await writingRepository.settle(row.id, { state, modelId: model.id, usage: answer.usage, ...priced, reply: parsed.reply, droppedFields: parsed.droppedFields, contactStripped: parsed.contactStripped, latencyMs: Date.now() - started });
      if (!settled) throw new Error(`[writing] ${row.id} was settled by another call`);
      return { writingId: row.id, reply: parsed.reply, droppedFields: parsed.droppedFields, contactStripped: parsed.contactStripped, costPaise: priced.costPaise, replayed: false };
    } catch (error) {
      if (!(error instanceof WritingFailure)) throw error;
      failure = error;
      failedModel = model;
      if (error.kind !== WRITING_FAILURE.UNAVAILABLE || deadline.aborted) break;
    }
  }

  const state = {
    [WRITING_FAILURE.REFUSED]: WritingState.REFUSED,
    [WRITING_FAILURE.UNCERTAIN]: WritingState.UNKNOWN,
    [WRITING_FAILURE.BAD_OUTPUT]: WritingState.FAILED,
    [WRITING_FAILURE.UNAVAILABLE]: WritingState.FAILED,
  }[failure.kind];
  // Billed usage is recorded when known; nothing sent costs nothing; otherwise the reservation stands.
  const billed = failure.usage
    ? cost(failure.usage, failedModel)
    : failure.kind === WRITING_FAILURE.UNAVAILABLE
      ? { costMicroUsd: 0, costPaise: 0 }
      : {};
  const recorded = await writingRepository.fail(row.id, { state, modelId: failedModel.id, error: failure.message, latencyMs: Date.now() - started, usage: failure.usage ?? undefined, ...billed });
  if (!recorded) console.error(`[writing] ${row.id} was settled by another call before its failure was recorded`);
  throw failure;
}

/** A purpose's settled reply, typed by the purpose; `run` is for `LISTING_SUGGEST` as it always was. */
async function run(prepared: PreparedWriting, reserved: Reserved, signal: AbortSignal): Promise<WritingResult> {
  return (await execute(prepared, reserved, signal)) as WritingResult;
}

/** `BULK_GROUP` (bulk-photo-drop D3): the same ledger, a reply of groups. */
async function runBulkGroup(prepared: PreparedWriting, reserved: Reserved, signal: AbortSignal): Promise<WritingResult<BulkGroupReply>> {
  return (await execute(prepared, reserved, signal)) as WritingResult<BulkGroupReply>;
}

/** `ANSWER_READ` (bulk-photo-drop D7): the same ledger, a reply of permitted-answer keys. */
async function runAnswerRead(prepared: PreparedWriting, reserved: Reserved, signal: AbortSignal): Promise<WritingResult<AnswerReadReply>> {
  return (await execute(prepared, reserved, signal)) as WritingResult<AnswerReadReply>;
}

/** `VOICE_TRANSCRIBE` (voice-input D4): the same ledger, the words and numbers heard; the note's reservation is the row it settles. */
async function runVoiceTranscribe(prepared: PreparedWriting, reserved: Reserved, signal: AbortSignal): Promise<WritingResult<VoiceTranscribeReply>> {
  return (await execute(prepared, reserved, signal)) as WritingResult<VoiceTranscribeReply>;
}

/** `VIDEO_READ` (video-input D4): the same ledger; the read's reservation, made at create, is the row it settles. */
async function runVideoRead(prepared: PreparedWriting, reserved: Reserved, signal: AbortSignal): Promise<WritingResult<VideoReadReply>> {
  return (await execute(prepared, reserved, signal)) as WritingResult<VideoReadReply>;
}

/** `CHAT_READ` (listing-chat D4): the same ledger, a reply of one intent; the caller's ask id is the row's key. */
async function runChatRead(prepared: PreparedWriting, reserved: Reserved, signal: AbortSignal): Promise<WritingResult<ChatReadReply>> {
  return (await execute(prepared, reserved, signal)) as WritingResult<ChatReadReply>;
}

export const writingPort = { prepare, reserve, run, runBulkGroup, runAnswerRead, runVoiceTranscribe, runChatRead, runVideoRead };
