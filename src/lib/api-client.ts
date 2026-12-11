import { ApiError, readApiError } from "@/lib/api-error";
import { API_CLIENT_COPY } from "@/lib/lib-copy";

/** `body` takes a plain value (sent as JSON) or a `FormData`/`Blob` (sent as it is). */
export type ApiRequestInit = Omit<RequestInit, "body"> & { body?: unknown; timeoutMs?: number } & RetrySafe;

/**
 * A request that is not a GET may have landed even when no reply came back, so its failure
 * never invites a blind retry. `retrySafe` marks one that changes nothing, such as a dry run.
 */
type RetrySafe = { retrySafe?: boolean };

/** Long enough for a form on slow mobile data, short enough that a hung request ends in words. */
export const DEFAULT_TIMEOUT_MS = 30_000;
/** For a request that carries files or many rows: ten 5 MB photos at 3 Mbps is over two minutes. */
export const TRANSFER_TIMEOUT_MS = 300_000;

export const OFFLINE_MESSAGE = API_CLIENT_COPY.offline;
export const OFFLINE_UNSURE_MESSAGE = API_CLIENT_COPY.offlineUnsure;
/** Online, yet nothing came back: a stopped server or a blocked request, not the connection. */
export const UNREACHABLE_MESSAGE = API_CLIENT_COPY.unreachable;
export const UNREACHABLE_UNSURE_MESSAGE = API_CLIENT_COPY.unreachableUnsure;
/** Chrome refuses, with a bare TypeError, a picked file that was edited on disk afterwards. */
export const FILE_NOT_SENT_MESSAGE = API_CLIENT_COPY.fileNotSent;
export const FILE_NOT_SENT_UNSURE_MESSAGE = API_CLIENT_COPY.fileNotSentUnsure;
export const TIMEOUT_MESSAGE = API_CLIENT_COPY.timeout;
/** A write that timed out may still have landed; a blind retry could do it twice. */
export const TIMEOUT_UNSURE_MESSAGE = API_CLIENT_COPY.timeoutUnsure;

const READS = new Set(["GET", "HEAD"]);

/** A body sent as it is (a file or a form), rather than as JSON. */
function isRawBody(body: unknown): body is FormData | Blob {
  return body instanceof FormData || body instanceof Blob;
}

function mayHaveLanded(method: string | undefined, retrySafe: boolean | undefined): boolean {
  return !retrySafe && !READS.has((method ?? "GET").toUpperCase());
}

/** The words for a request that got no reply at all, or null when the error is not one of those. */
function noReplyError(error: unknown, raw: boolean, unsure: boolean): ApiError | null {
  if (isTimeout(error)) return new ApiError(unsure ? TIMEOUT_UNSURE_MESSAGE : TIMEOUT_MESSAGE, 0);
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return new ApiError(unsure ? OFFLINE_UNSURE_MESSAGE : OFFLINE_MESSAGE, 0);
  }
  // fetch rejects with a TypeError only when nothing came back at all.
  if (!(error instanceof TypeError)) return null;
  if (raw) return new ApiError(unsure ? FILE_NOT_SENT_UNSURE_MESSAGE : FILE_NOT_SENT_MESSAGE, 0);
  return new ApiError(unsure ? UNREACHABLE_UNSURE_MESSAGE : UNREACHABLE_MESSAGE, 0);
}

export function withTimeout(signal: AbortSignal | null | undefined, ms: number): AbortSignal {
  const timeout = AbortSignal.timeout(ms);
  if (!signal) return timeout;
  // AbortSignal.any is missing on older Safari; the caller's own signal then wins.
  return typeof AbortSignal.any === "function" ? AbortSignal.any([signal, timeout]) : signal;
}

/**
 * The one place the browser calls our API (ADR-0048). Every `*ApiClient` sends through
 * this, so a failure is always an `ApiError` carrying the envelope's field details, and an
 * empty reply is `undefined` rather than a JSON parse error.
 */
export async function apiRequest<T = void>(url: string, init: ApiRequestInit = {}): Promise<T> {
  const { body, headers, timeoutMs = DEFAULT_TIMEOUT_MS, signal, retrySafe, ...rest } = init;
  const raw = isRawBody(body);
  const unsure = mayHaveLanded(rest.method, retrySafe);
  let response: Response;
  try {
    response = await fetch(url, {
      ...rest,
      signal: withTimeout(signal, timeoutMs),
      headers: body === undefined || raw ? headers : { "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : raw ? (body as BodyInit) : JSON.stringify(body),
    });
  } catch (error) {
    // The caller cancelled: theirs to handle, not a failure to show.
    if (signal?.aborted) throw error;
    throw noReplyError(error, raw, unsure) ?? error;
  }

  if (!response.ok) throw await readApiError(response);
  if (!response.headers.get("content-type")?.includes("application/json")) return undefined as T;
  try {
    return (await response.json()) as T;
  } catch (error) {
    // The deadline covers the body too: a reply that stalls halfway is still a timeout.
    if (!signal?.aborted && isTimeout(error)) throw new ApiError(unsure ? TIMEOUT_UNSURE_MESSAGE : TIMEOUT_MESSAGE, 0);
    throw error;
  }
}

function isTimeout(error: unknown): boolean {
  return error instanceof DOMException && error.name === "TimeoutError";
}

/** A file our API makes, as bytes — a download whose failure still arrives as an `ApiError`. */
export async function apiDownload(
  url: string,
  { timeoutMs = TRANSFER_TIMEOUT_MS, retrySafe, ...init }: Pick<RequestInit, "method" | "body"> & { timeoutMs?: number } & RetrySafe = {},
): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: withTimeout(null, timeoutMs) });
  } catch (error) {
    throw noReplyError(error, isRawBody(init.body), mayHaveLanded(init.method, retrySafe)) ?? error;
  }
  if (!response.ok) throw await readApiError(response);
  return await response.blob();
}
