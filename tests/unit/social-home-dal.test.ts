/** Each figure fails alone (social-home D1; ux Partial): a rejected or slow owner is left out, the rest answer. */
import { afterEach, describe, expect, it, vi } from "vitest";

const never = () => new Promise<never>(() => undefined);

vi.mock("@/data-access-layer/channels.dal", () => ({ channelsDAL: { overview: vi.fn(async () => ({ instagram: null, whatsapp: null })) } }));
vi.mock("@server/inbox/inbox-read.service", () => ({ inboxRead: { counts: vi.fn(async () => { throw new Error("db down"); }) } }));
vi.mock("@server/automations/auto-reply.service", () => ({ autoReplyService: { answeredThisWeek: vi.fn(async () => 34) } }));
vi.mock("@server/social/posts.read", () => ({ postsRead: { week: vi.fn(never), waiting: vi.fn(async () => []) } }));
vi.mock("@server/campaigns/whatsapp-send.service", () => ({ whatsAppSendService: { spendThisMonth: vi.fn(async () => ({ month: "2026-12", spentPaise: 0, reservedPaise: 0, limitPaise: null, heldCount: 0 })) } }));

afterEach(() => vi.useRealTimers());

describe("the Home card's figures", () => {
  it("omits a figure that failed or took over 800 ms and keeps the rest (spec A1 with a stub)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.useFakeTimers();
    const { socialHomeDAL, FIGURE_MS } = await import("@/data-access-layer/org/social-home.dal");
    const read = socialHomeDAL.figures("org-1");
    await vi.advanceTimersByTimeAsync(FIGURE_MS);
    const figures = await read;
    expect(figures.inbox).toBeNull();
    expect(figures.posts).toBeNull();
    expect(figures.answered).toBe(34);
    expect(figures.connections).toEqual({ instagram: null, whatsapp: null });
    expect(figures.waiting).toEqual([]);
  });
});
