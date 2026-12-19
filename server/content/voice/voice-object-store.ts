import { AwsClient } from "aws4fetch";
import { OUTBOUND_TIMEOUT_MS, transferTimeoutFor } from "@server/shared/deadline";
import { VOICE_LINK_SECONDS, VOICE_MAX_BYTES } from "@server/content/voice/voice.types";

/**
 * The private store a voice note lives in until it is written out (voice-input trd D1): a second R2 bucket with its own
 * credentials and no public domain. It exposes a short link to write one key, a look at it, a read for the job and a
 * delete, and nothing else — no public URL, no listing — so no media-library path can reach a recording. Only
 * `content/voice/` imports it (`tests/unit/module-boundaries.test.ts`).
 */

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

let cached: { client: AwsClient; endpoint: string; key: string } | null = null;

function store() {
  const key = `${process.env.VOICE_R2_ACCESS_KEY_ID}:${process.env.VOICE_R2_BUCKET}`;
  if (cached?.key === key) return cached;
  cached = {
    key,
    // `auto`: R2 ignores the region but the signature does not.
    client: new AwsClient({ accessKeyId: required("VOICE_R2_ACCESS_KEY_ID"), secretAccessKey: required("VOICE_R2_SECRET_ACCESS_KEY"), service: "s3", region: "auto" }),
    // The account is the media bucket's: one endpoint, two buckets, two credentials.
    endpoint: `${required("R2_ENDPOINT").replace(/\/+$/, "")}/${required("VOICE_R2_BUCKET")}`,
  };
  return cached;
}

const urlFor = (objectKey: string) => `${store().endpoint}/${objectKey.split("/").map(encodeURIComponent).join("/")}`;

/**
 * Permission to write one object of one type at one key, for ten minutes. The content type is signed, so the
 * browser cannot change it; a size cannot be signed on R2, so it is checked after the upload (D3).
 */
export async function presignVoiceUpload(objectKey: string, contentType: string): Promise<string> {
  const signed = await store().client.sign(
    new Request(`${urlFor(objectKey)}?X-Amz-Expires=${VOICE_LINK_SECONDS}`, { method: "PUT", headers: { "content-type": contentType } }),
    { aws: { signQuery: true, allHeaders: true } },
  );
  return signed.url;
}

/** What the store holds at a key, or null when nothing does. */
export async function headVoice(objectKey: string): Promise<{ contentLength: number; contentType: string } | null> {
  const response = await store().client.fetch(urlFor(objectKey), { method: "HEAD", signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS.quick) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Could not inspect a voice note: ${response.status}`);
  return { contentLength: Number(response.headers.get("content-length") ?? 0), contentType: response.headers.get("content-type") ?? "application/octet-stream" };
}

/** The bytes, for the job. Past 3 MB it refuses without reading the body. */
export async function readVoice(objectKey: string): Promise<Buffer> {
  const response = await store().client.fetch(urlFor(objectKey), { method: "GET", signal: AbortSignal.timeout(transferTimeoutFor(VOICE_MAX_BYTES)) });
  if (!response.ok) throw new Error(`Could not read a voice note: ${response.status}`);
  if (Number(response.headers.get("content-length") ?? 0) > VOICE_MAX_BYTES) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("A voice note is over its size limit");
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength > VOICE_MAX_BYTES) throw new Error("A voice note is over its size limit");
  return bytes;
}

/** Remove a recording. A key already gone is success: the intent is that it is gone. */
export async function deleteVoice(objectKey: string): Promise<void> {
  const response = await store().client.fetch(urlFor(objectKey), { method: "DELETE", signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS.quick) });
  if (!response.ok && response.status !== 404) throw new Error(`Could not delete a voice note: ${response.status}`);
}
