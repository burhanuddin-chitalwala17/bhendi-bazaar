/** An upgrade held up by another open tab tells the person to close it, and carries on when it does (voice-input review, v1 to v2). */
import { afterEach, describe, expect, it, vi } from "vitest";
import { openOfflineDb } from "@/lib/offline/offline-db";
import { OFFLINE_COPY } from "@/lib/offline/offline-copy";

afterEach(() => vi.unstubAllGlobals());

describe("opening the phone's database while another tab holds an older version", () => {
  it("says to close the other tabs, and resolves once the upgrade goes through", async () => {
    const request: Record<string, unknown> = { result: { objectStoreNames: { contains: () => true }, createObjectStore: vi.fn() } };
    vi.stubGlobal("indexedDB", { open: () => request });
    const told = vi.fn();
    const opened = openOfflineDb(told);
    (request.onblocked as () => void)();
    expect(told).toHaveBeenCalledWith(OFFLINE_COPY.blocked);
    (request.onsuccess as () => void)();
    await expect(opened).resolves.toBe(request.result);
  });
});
