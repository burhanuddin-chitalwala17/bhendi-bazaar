import { WRITING_FAILURE, WritingFailure, type MediaResolution, type WritingAudio, type WritingImage, type WritingVideo, type WritingTier, type WritingUsage } from "@server/content/writing/writing.types";
import { OUTBOUND_TIMEOUT_MS } from "@server/shared/deadline";
import type { WritingAdapterKey, WritingModel } from "@server/content/writing/registry";

/**
 * One provider's text API (ai-listing-assist trd D3). An adapter is the only code that knows a
 * provider's host, field names and how it says no; everything it returns is in our terms.
 */
export interface WritingAdapterCall {
  /** The platform's words. */
  instructions: string;
  /** The shop's data, sent as a part of its own (trd D7). */
  data: string;
  images: WritingImage[];
  /** A recording, as a part after the data (voice-input D4). */
  audio?: WritingAudio;
  /** A video's reading copy, sent inline before the photos (video-input D4). */
  video?: WritingVideo;
  /** The purpose's reply schema as JSON schema. */
  responseSchema: Record<string, unknown>;
  maxOutputTokens: number;
  mediaResolution: MediaResolution;
  /** The provider's service tier; absent means its standard one. */
  tier?: WritingTier;
  /** Introduce each image by its number, from 1, so a reply can name them (bulk-photo-drop D3). */
  numberImages?: boolean;
  /** How long the connection may stay open, when longer than a small transfer (a Flex call waits minutes). */
  deadlineMs?: number;
}

export interface WritingAnswer {
  /** The reply, decoded from JSON but not yet checked (reply.ts does that). */
  json: unknown;
  usage: WritingUsage;
}

export interface WritingAdapter {
  key: WritingAdapterKey;
  /** Whether its credentials are set at all — asked before it is chosen, never after. */
  isConfigured(): boolean;
  /** A reply, or a `WritingFailure`. `signal` carries the caller's deadline and abort (trd D8). */
  call(model: WritingModel, input: WritingAdapterCall, signal: AbortSignal): Promise<WritingAnswer>;
}

/**
 * `fetch` under the caller's signal. A connection that never opened is UNAVAILABLE; once sent, a
 * timeout or an abort is UNCERTAIN, because the provider may have billed it (trd D8).
 */
export async function signalledFetch(url: string, init: RequestInit, signal: AbortSignal, boundMs: number = OUTBOUND_TIMEOUT_MS.transfer): Promise<Response> {
  // The caller's deadline decides; the transfer bound only stops a caller that passed none.
  return await fetch(url, { ...init, signal: AbortSignal.any([signal, AbortSignal.timeout(boundMs)]) }).catch((cause: unknown) => {
    const name = cause instanceof Error ? cause.name : "network";
    const stopped = signal.aborted || name === "TimeoutError" || name === "AbortError";
    throw new WritingFailure(stopped ? WRITING_FAILURE.UNCERTAIN : WRITING_FAILURE.UNAVAILABLE, name);
  });
}
