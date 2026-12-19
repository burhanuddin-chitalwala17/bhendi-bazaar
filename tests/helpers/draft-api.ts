/**
 * A stand-in for the draft routes (listing-drafts D13), for the form's tests: it answers what `ProductsApiClient` asks
 * and records every body. `apiRequest` is replaced with `handler`, so nothing here reaches a network.
 */
import { ApiError } from "@/lib/api-error";

export interface RecordedCall {
  kind: "create" | "save" | "putOnSale" | "remove";
  url: string;
  body: Record<string, unknown>;
}

type Reply = unknown | ((call: RecordedCall) => unknown);

export function draftApi() {
  const calls: RecordedCall[] = [];
  const replies: Partial<Record<RecordedCall["kind"], Reply[]>> = {};
  let version = 0;
  let name = "";

  const refusals: Array<{ when: (call: RecordedCall) => boolean; error: Error }> = [];
  /** Refuse every call of this kind whose body satisfies `when`, as the server refuses a SKU the shop already uses. */
  const refuseWhen = (when: (call: RecordedCall) => boolean, error: Error) => void refusals.push({ when, error });

  /** Queue an answer for the next call of a kind: a value, an `ApiError` to throw, or a function of the call. */
  const next = (kind: RecordedCall["kind"], reply: Reply) => void (replies[kind] ??= []).push(reply);

  const handler = async (url: string, init: { method?: string; body?: unknown } = {}) => {
    const method = (init.method ?? "GET").toUpperCase();
    const body = (init.body ?? {}) as Record<string, unknown>;
    const kind: RecordedCall["kind"] | null =
      method === "POST" && url.endsWith("/drafts") ? "create"
        : method === "PATCH" && url.endsWith("/draft") ? "save"
          : method === "POST" && url.endsWith("/put-on-sale") ? "putOnSale"
            : method === "DELETE" && url.endsWith("/draft") ? "remove"
              : null;
    if (!kind) throw new Error(`Unexpected request ${method} ${url}`);
    const call: RecordedCall = { kind, url, body };
    calls.push(call);
    const refusal = refusals.find((r) => r.when(call));
    if (refusal) throw refusal.error;
    if (typeof body.name === "string") name = body.name;
    const queued = replies[kind]?.shift();
    if (queued instanceof Error) throw queued;
    if (queued !== undefined) return typeof queued === "function" ? (queued as (c: RecordedCall) => unknown)(call) : queued;
    if (kind === "create") return { id: "d-1", version: (version = 1), lastEditedAt: new Date(), draftStep: null, putOnSaleAt: null };
    // A save answers the version the device claimed, plus one: the server's own compare-and-set, as the repository does it.
    if (kind === "save") return { id: "d-1", version: (version = Number(body.seenVersion ?? version) + 1), lastEditedAt: new Date(), draftStep: null, putOnSaleAt: null };
    if (kind === "remove") return { removed: true };
    return { status: "onSale", product: { id: "d-1", slug: "emerald-abaya", name: name || "Emerald Abaya", price: 249_900, thumbnail: "https://cdn.example.com/1.jpg", version: version + 1, stock: 1 } };
  };

  return {
    handler,
    calls,
    next,
    /** Forget queued answers and refusals between tests. */
    reset: () => {
      calls.length = 0;
      for (const key of Object.keys(replies)) delete replies[key as keyof typeof replies];
      refusals.length = 0;
    },
    refuseWhen,
    of: (kind: RecordedCall["kind"]) => calls.filter((call) => call.kind === kind),
    /** Each field as the last call that named it sent it: what the server holds when the seller is done. */
    merged: () => Object.assign({}, ...calls.filter((call) => call.kind === "create" || call.kind === "save").map((call) => call.body)) as Record<string, unknown>,
    /** A 422 the way the route answers it, as the client throws it. */
    missing: (items: string[], reason?: string) => new ApiError("Missing", 422, [], false, { status: "missing", missing: items, ...(reason ? { reason } : {}) }),
  };
}

export type DraftApi = ReturnType<typeof draftApi>;
