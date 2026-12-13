/**
 * How a message's file is answered (inbox-core D2, R8; decisions Q27). The buyer chose its type, so
 * only what plays or shows is served inline; anything else downloads. Pure.
 */

const INLINE = /^(audio|video)\/[\w.+-]+$|^image\/(jpeg|png|gif|webp)$/;

export function servedAs(mimeType: string | null): { type: string; disposition: "inline" | "attachment" } {
  return mimeType && INLINE.test(mimeType) ? { type: mimeType, disposition: "inline" } : { type: "application/octet-stream", disposition: "attachment" };
}

/** A `Range: bytes=` header as an inclusive span of `size` bytes; null for none, "unsatisfiable" past the end. */
export function byteRange(header: string | null, size: number): { start: number; end: number } | "unsatisfiable" | null {
  const range = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!range || (!range[1] && !range[2]) || size === 0) return null;
  const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  return start > end || start >= size ? "unsatisfiable" : { start, end };
}
