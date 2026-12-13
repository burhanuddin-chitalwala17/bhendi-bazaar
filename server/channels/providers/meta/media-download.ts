import { SOCIAL_ERROR } from "../../social/types";
import { MetaError } from "./errors";

/** A file's body, refused past `maxBytes` whether or not it said its length: a chat's file is held in memory. */
export async function cappedBody(response: Response, maxBytes: number, step: string): Promise<Buffer> {
  if (Number(response.headers.get("content-length") ?? 0) > maxBytes) throw new MetaError(SOCIAL_ERROR.REFUSED, step);
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new MetaError(SOCIAL_ERROR.REFUSED, step);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
