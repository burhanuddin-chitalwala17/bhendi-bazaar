import { AwsClient } from "aws4fetch";
import { VOICE_LINK_SECONDS } from "@server/content/voice/voice.constants";
import { OUTBOUND_TIMEOUT_MS, transferTimeoutFor } from "@server/shared/deadline";

/**
 * The private store a spoken note or a video lives in until it is written out (voice-input trd D1, video-input trd D3): a second
 * R2 bucket with its own credentials and no public domain. It exposes short links to write one key (or one part of one), a look at
 * it, a read for the job, a link to read a frame, and a delete, and nothing else — no public URL, no listing of keys — so no
 * media-library path can reach a recording. Only `content/voice/` and `content/video/` import it
 * (`tests/unit/module-boundaries.test.ts`). The bucket's prefix rules are in docs/OPERATIONS.md.
 */

/** How long a signed link to write lives: the voice note's constant, so the two cannot drift. */
export const PRIVATE_LINK_SECONDS = VOICE_LINK_SECONDS;
/** A frame the shop is shown (D5). */
const FRAME_LINK_SECONDS = 300;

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
 * browser cannot change it; a size cannot be signed on R2, so it is checked after the upload.
 */
export async function presignPut(objectKey: string, contentType: string): Promise<string> {
  const signed = await store().client.sign(
    new Request(`${urlFor(objectKey)}?X-Amz-Expires=${PRIVATE_LINK_SECONDS}`, { method: "PUT", headers: { "content-type": contentType } }),
    { aws: { signQuery: true, allHeaders: true } },
  );
  return signed.url;
}

/** Permission to read one object for five minutes (a frame the shop is shown, D5). */
export async function presignGet(objectKey: string): Promise<string> {
  const signed = await store().client.sign(new Request(`${urlFor(objectKey)}?X-Amz-Expires=${FRAME_LINK_SECONDS}`, { method: "GET" }), { aws: { signQuery: true } });
  return signed.url;
}

/** What the store holds at a key, or null when nothing does. */
export async function headObject(objectKey: string): Promise<{ contentLength: number; contentType: string } | null> {
  const response = await store().client.fetch(urlFor(objectKey), { method: "HEAD", signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS.quick) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Could not inspect a private object: ${response.status}`);
  return { contentLength: Number(response.headers.get("content-length") ?? 0), contentType: response.headers.get("content-type") ?? "application/octet-stream" };
}

/** The bytes, for the job. Past `maxBytes` it refuses without reading the body. */
export async function readObject(objectKey: string, maxBytes: number): Promise<Buffer> {
  const response = await store().client.fetch(urlFor(objectKey), { method: "GET", signal: AbortSignal.timeout(transferTimeoutFor(maxBytes)) });
  if (!response.ok) throw new Error(`Could not read a private object: ${response.status}`);
  if (Number(response.headers.get("content-length") ?? 0) > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("A private object is over its size limit");
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.byteLength > maxBytes) throw new Error("A private object is over its size limit");
  return bytes;
}

/** Remove an object. A key already gone is success: the intent is that it is gone. */
export async function deleteObject(objectKey: string): Promise<void> {
  const response = await store().client.fetch(urlFor(objectKey), { method: "DELETE", signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS.quick) });
  if (!response.ok && response.status !== 404) throw new Error(`Could not delete a private object: ${response.status}`);
}

// ---- Multipart (video-input D3): an upload id, numbered parts sent independently, the parts received listed, a complete call. ----

/** The upload is not there (never started, aborted, or aborted by the bucket's one-day rule): start it again from the first part. */
export class UploadGone extends Error {
  constructor() {
    super("The multipart upload is gone");
    this.name = "UploadGone";
  }
}

/** The store refused to put the parts together (a part missing, or one too small): the device sends them again. */
export class UploadRejected extends Error {
  constructor(status: number) {
    super(`The store refused to complete the upload: ${status}`);
    this.name = "UploadRejected";
  }
}

export interface ReceivedPart {
  partNumber: number;
  size: number;
  /** As the store sent it, quotes included: given back unchanged to complete. */
  etag: string;
}

const tag = (xml: string, name: string) => xml.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1];

/** Begin a multipart upload of one object of one type; the id names it from here on. */
export async function startParts(objectKey: string, contentType: string): Promise<string> {
  const response = await store().client.fetch(`${urlFor(objectKey)}?uploads`, { method: "POST", headers: { "content-type": contentType }, signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS.quick) });
  if (!response.ok) throw new Error(`Could not start a multipart upload: ${response.status}`);
  const uploadId = tag(await response.text(), "UploadId");
  if (!uploadId) throw new Error("The store did not name the multipart upload");
  return uploadId;
}

/** Permission to send one numbered part for ten minutes; the part number and the upload id are signed. */
export async function presignPart(objectKey: string, uploadId: string, partNumber: number): Promise<string> {
  const query = new URLSearchParams({ partNumber: String(partNumber), uploadId, "X-Amz-Expires": String(PRIVATE_LINK_SECONDS) });
  const signed = await store().client.sign(new Request(`${urlFor(objectKey)}?${query}`, { method: "PUT" }), { aws: { signQuery: true } });
  return signed.url;
}

/** The parts the store holds for an upload, in order; `UploadGone` when it holds no such upload. */
export async function listParts(objectKey: string, uploadId: string): Promise<ReceivedPart[]> {
  const parts: ReceivedPart[] = [];
  let marker = "0";
  for (let page = 0; page < 20; page++) {
    const query = new URLSearchParams({ uploadId, "part-number-marker": marker });
    const response = await store().client.fetch(`${urlFor(objectKey)}?${query}`, { method: "GET", signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS.quick) });
    if (response.status === 404) throw new UploadGone();
    if (!response.ok) throw new Error(`Could not list the parts: ${response.status}`);
    const xml = await response.text();
    for (const block of xml.match(/<Part>[\s\S]*?<\/Part>/g) ?? []) {
      parts.push({ partNumber: Number(tag(block, "PartNumber")), size: Number(tag(block, "Size")), etag: tag(block, "ETag") ?? "" });
    }
    if (tag(xml, "IsTruncated") !== "true") return parts;
    marker = tag(xml, "NextPartNumberMarker") ?? String(parts.at(-1)?.partNumber ?? 0);
  }
  return parts;
}

/** Put the received parts together, in order. */
export async function completeParts(objectKey: string, uploadId: string, parts: readonly ReceivedPart[]): Promise<void> {
  const body = `<CompleteMultipartUpload>${parts.map((p) => `<Part><PartNumber>${p.partNumber}</PartNumber><ETag>${p.etag}</ETag></Part>`).join("")}</CompleteMultipartUpload>`;
  const response = await store().client.fetch(`${urlFor(objectKey)}?${new URLSearchParams({ uploadId })}`, { method: "POST", headers: { "content-type": "application/xml" }, body, signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS.transfer) });
  if (response.status === 404) throw new UploadGone();
  if (response.status >= 400 && response.status < 500) throw new UploadRejected(response.status);
  if (!response.ok) throw new Error(`Could not complete the upload: ${response.status}`);
  // S3 may answer 200 with an error document when the failure came after the headers.
  if (/<Error>/.test(await response.text())) throw new UploadRejected(200);
}

/** Throw away an upload and its parts. One already gone is success. */
export async function abortParts(objectKey: string, uploadId: string): Promise<void> {
  const response = await store().client.fetch(`${urlFor(objectKey)}?${new URLSearchParams({ uploadId })}`, { method: "DELETE", signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS.quick) });
  if (!response.ok && response.status !== 404) throw new Error(`Could not abort the upload: ${response.status}`);
}

/** Put bytes the worker made (a frame cut from a video, D4.6) at a key. Never a link: only the shop's own signed read reaches it. */
export async function putObject(objectKey: string, bytes: Buffer, contentType: string): Promise<void> {
  const response = await store().client.fetch(urlFor(objectKey), { method: "PUT", headers: { "content-type": contentType }, body: new Uint8Array(bytes), signal: AbortSignal.timeout(OUTBOUND_TIMEOUT_MS.transfer) });
  if (!response.ok) throw new Error(`Could not store a private object: ${response.status}`);
}
