/**
 * "What we found in your video" (video-input U5): D5's ticks, words and empty states, D6's refusals, what a use means for the screen,
 * and D7's adoption of the draft's version. The frames' pictures, the routes and the model are stubbed; a real read needs a phone.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-error";
import type { VideoReadDTO, VideoUseDTO } from "@server/content/video/video.types";
import { VIDEO_COPY } from "@/components/listing/video/video-copy";
import { WhatWeFound } from "@/components/listing/video/WhatWeFound";
import { USE, problemOfUse } from "@/components/listing/video/useUseVideo";
import { FOUND, foundKindOf } from "@/components/listing/video/useVideoRead";
import { AFTER_USE, addedOnSale, adoptedMedia, afterUse, formMediaOf, mergedMedia, resultOfUse } from "@/components/listing/video/video-use";

vi.mock("next/image", () => ({ default: ({ alt }: { alt: string }) => <span data-testid="frame" aria-label={alt} /> }));

const L = VIDEO_COPY.found;
const frames = [1, 2, 3, 4].map((n) => ({ n, atMs: n * 1000, caption: ["Front", "Close-up of the print", "Back", "Sleeve"][n - 1], url: `https://store/${n}` }));
const read = (over: Partial<VideoReadDTO> = {}): VideoReadDTO => ({
  id: "r1", productId: "p1", state: "DONE", failure: null, attempt: 1, showToBuyers: false, seen: "CLEAR", text: "cotton hai, M L XL", numbers: [], partial: false,
  contactHeard: false, frames, expiresAt: null, used: false, expired: false, gallery: null, ...over,
});
const idle = { kind: USE.IDLE } as const;

function show(over: Partial<VideoReadDTO> = {}, extra: Partial<Parameters<typeof WhatWeFound>[0]> = {}) {
  const onWrite = vi.fn();
  const onLeave = vi.fn();
  render(<WhatWeFound read={read(over)} galleryCount={0} notes="" busy={false} problem={idle} onWrite={onWrite} onLeave={onLeave} {...extra} />);
  return { onWrite, onLeave };
}

describe("D5: the frames, the words, Write it for me (A5, A6)", () => {
  it("shows the signed-off words, four unticked frames and the words to correct (A5)", () => {
    show();
    expect(screen.getByText(L.title)).toBeInTheDocument();
    expect(screen.getByText(L.lead)).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox")).toHaveLength(4);
    expect(screen.getAllByRole("checkbox").every((box) => !(box as HTMLInputElement).checked)).toBe(true);
    expect(screen.getByText(L.ticked(0, 4))).toBeInTheDocument();
    expect(screen.getByDisplayValue("cotton hai, M L XL")).toBeInTheDocument();
    expect(screen.getByText(L.private)).toBeInTheDocument();
  });

  it("ticking two frames sends exactly those two, in the order ticked (A6)", () => {
    const { onWrite } = show();
    fireEvent.click(screen.getByLabelText("Close-up of the print"));
    fireEvent.click(screen.getByLabelText("Front"));
    expect(screen.getByText(L.ticked(2, 4))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: L.writeIt }));
    expect(onWrite).toHaveBeenCalledWith({ frames: [2, 1], text: "cotton hai, M L XL", notes: "" });
  });

  it("sends the words as corrected, and null when they are cleared (A5)", () => {
    const { onWrite } = show();
    fireEvent.change(screen.getByDisplayValue("cotton hai, M L XL"), { target: { value: "cotton hai, S M L" } });
    fireEvent.click(screen.getByRole("button", { name: L.writeIt }));
    expect(onWrite).toHaveBeenLastCalledWith({ frames: [], text: "cotton hai, S M L", notes: "" });
    fireEvent.change(screen.getByDisplayValue("cotton hai, S M L"), { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: L.writeIt }));
    expect(onWrite).toHaveBeenLastCalledWith({ frames: [], text: null, notes: "" });
  });

  it("will not tick past the gallery's room, and says so (D5 Many items)", () => {
    show({}, { galleryCount: 8 });
    fireEvent.click(screen.getByLabelText("Front"));
    fireEvent.click(screen.getByLabelText("Back"));
    fireEvent.click(screen.getByLabelText("Sleeve"));
    expect(screen.getByText(L.tooMany(10))).toBeInTheDocument();
    expect((screen.getByLabelText("Sleeve") as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByLabelText("Back"));
    expect(screen.queryByText(L.tooMany(10))).not.toBeInTheDocument();
  });

  it("says a shown video will be in the gallery once it's ready", () => {
    show({ showToBuyers: true });
    expect(screen.getByText(L.gallery)).toBeInTheDocument();
    expect(screen.queryByText(L.private)).not.toBeInTheDocument();
  });

  it("sends the notes typed since the upload, so the server knows to write again (Q13)", () => {
    const { onWrite } = show({}, { notes: "pure cotton" });
    fireEvent.click(screen.getByRole("button", { name: L.writeIt }));
    expect(onWrite).toHaveBeenCalledWith({ frames: [], text: "cotton hai, M L XL", notes: "pure cotton" });
  });
});

describe("D5: nothing found, partial, stale, refused (A8)", () => {
  it("a dark, silent video says why and offers Add photos and Type a note, with no Write it for me (A8)", () => {
    const { onLeave } = show({ seen: "DARK", failure: "TOO_DARK", text: null, frames: [] });
    expect(screen.getByText(L.couldntMake(L.both(L.dark, L.heardNothing)))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: L.writeIt })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: L.addPhotos }));
    fireEvent.click(screen.getByRole("button", { name: L.typeNote }));
    expect(onLeave).toHaveBeenCalledTimes(2);
  });

  it("frames but no words: offered, with the line about typing a note (R9)", () => {
    show({ text: null });
    expect(screen.getByText(L.noWords)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: L.writeIt })).toBeInTheDocument();
  });

  it("words but no frames: offered, with the line about adding a photo (R9)", () => {
    show({ frames: [] });
    expect(screen.getByText(L.noFrames)).toBeInTheDocument();
    expect(screen.getByDisplayValue("cotton hai, M L XL")).toBeInTheDocument();
  });

  it("an expired read says so and offers Add photos (Stale)", () => {
    const { onLeave } = show({ expired: true, text: null, frames: [] });
    expect(screen.getByText(L.expired)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: L.addPhotos }));
    expect(onLeave).toHaveBeenCalled();
  });

  it("used on another device says so, and nothing can be written from it (Refused)", () => {
    show({}, { problem: { kind: USE.ALREADY_USED } });
    expect(screen.getByText(L.alreadyUsed)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: L.writeIt })).not.toBeInTheDocument();
  });

  it("a failed write keeps the card with the failure words and Write it for me to try again (Retryable)", () => {
    show({}, { problem: { kind: USE.FAILED } });
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: L.writeIt })).toBeInTheDocument();
  });

  it("a shown video not ready yet says so in the server's words and the card stays (NOT_READ)", () => {
    show({ showToBuyers: true }, { problem: { kind: USE.NOT_READ, message: "Your video is still being prepared for buyers. Try again in a minute." } });
    expect(screen.getByText("Your video is still being prepared for buyers. Try again in a minute.")).toBeInTheDocument();
  });

  it("a contact detail heard is left out of what is sent on, with the line the surface uses (voice-input Q13)", () => {
    show({ contactHeard: true });
    expect(screen.getByText(/We left out contact details/)).toBeInTheDocument();
  });

  it("a busy Write it for me is a pending button, never disabled", async () => {
    show({}, { busy: true });
    await waitFor(() => expect(screen.getByRole("button", { name: L.writeIt })).toHaveAttribute("aria-busy", "true"));
  });
});

describe("D6: what a refusal and a use mean", () => {
  const refuse = (reason: string, status = 409) => new ApiError("x", status, [{ path: "reason", message: reason }]);
  it.each([
    ["ALREADY_USED", USE.ALREADY_USED],
    ["EXPIRED", USE.EXPIRED],
    ["NOT_READ", USE.NOT_READ],
  ])("%s is read from details[0].message", (reason, kind) => {
    expect(problemOfUse(refuse(reason)).kind).toBe(kind);
  });
  it("anything else is a failure to try again", () => {
    expect(problemOfUse(new ApiError("boom", 500)).kind).toBe(USE.FAILED);
    expect(problemOfUse(new Error("x")).kind).toBe(USE.FAILED);
  });

  const use = (over: Partial<VideoUseDTO["suggestion"]> = {}, top: Partial<VideoUseDTO> = {}): VideoUseDTO => ({
    readId: "r1", onSale: false, version: 5, gallery: null, frames: [], framesLeftOut: 0, shown: null,
    suggestion: { mode: "applied", writingId: "w1", offers: { name: "Cotton kurta" }, applied: ["name"], ...over }, ...top,
  });
  it("an applied or offered suggestion is shown as it is, a changed one is written again, a removed photo is offered Write it again", () => {
    expect(afterUse(use())).toBe(AFTER_USE.SHOW);
    expect(afterUse(use({ mode: "offered" }))).toBe(AFTER_USE.SHOW);
    expect(afterUse(use({ mode: "write_again" }))).toBe(AFTER_USE.WRITE_AGAIN);
    expect(afterUse(use({ mode: "photos_changed" }))).toBe(AFTER_USE.PHOTOS_CHANGED);
    expect(afterUse(use({ mode: "none" }))).toBe(AFTER_USE.NOTHING);
  });
  it("the read's own suggestion is shown as a reply that was not asked for: nothing counted", () => {
    const reply = resultOfUse(use(), 3, null);
    expect(reply.askedOnProduct).toBe(0);
    expect(reply.applied).toEqual(["name"]);
    expect(reply.offers).toEqual({ name: "Cotton kurta" });
    expect(reply.photosUsed).toBe(3);
  });
});

describe("D5 reading of a read", () => {
  it("names what a read holds", () => {
    expect(foundKindOf(read())).toBe(FOUND.FULL);
    expect(foundKindOf(read({ text: null }))).toBe(FOUND.NO_WORDS);
    expect(foundKindOf(read({ frames: [] }))).toBe(FOUND.NO_FRAMES);
    expect(foundKindOf(read({ frames: [], text: null }))).toBe(FOUND.EMPTY);
    expect(foundKindOf(read({ failure: "NOTHING_SHOWN", seen: "NOTHING_SHOWN" }))).toBe(FOUND.EMPTY);
  });
});

describe("D7: adopting the server's gallery keeps what the shop just did in the form (U5 review)", () => {
  const img = (ref: string) => ({ kind: "IMAGE" as const, ref, isThumbnail: false, slot: null });
  it("a photo removed in the form at that moment is not brought back, a frame the server added joins the end, and the form's order stands", () => {
    const server = [img("a"), img("b"), img("f1")];
    const mine = [img("b"), img("a")];
    expect(adoptedMedia(server, mine, ["a", "b", "c"]).map((m) => m.ref)).toEqual(["b", "a", "f1"]);
    const removed = [img("a")];
    expect(adoptedMedia(server, removed, ["a", "b"]).map((m) => m.ref)).toEqual(["a", "f1"]);
  });
  it("is capped at the gallery's size", () => {
    const many = Array.from({ length: 12 }, (_, i) => img(`m${i}`));
    expect(adoptedMedia(many, [], []).length).toBeLessThanOrEqual(10);
  });
});

describe("D7: the gallery the server moved", () => {
  const server = { version: 7, media: [{ kind: "IMAGE" as const, ref: "a", isThumbnail: true, slot: null }, { kind: "VIDEO" as const, ref: "v", isThumbnail: false, slot: null }] };
  it("takes the server's gallery and keeps what was added here that no save has taken", () => {
    const mine = [{ kind: "IMAGE" as const, ref: "a", isThumbnail: true, slot: null, description: "front" }, { kind: "IMAGE" as const, ref: "b", isThumbnail: false, slot: null }];
    const merged = mergedMedia(formMediaOf(server, mine), mine);
    expect(merged.map((m) => m.ref)).toEqual(["a", "v", "b"]);
    expect(merged[0].description).toBe("front");
  });
  it("on a product on sale the ticked frames and a shown video are added to the form only", () => {
    const added = addedOnSale({ readId: "r", onSale: true, version: null, gallery: null, frames: [{ assetId: "x", ref: "f1" }], framesLeftOut: 0, shown: { assetId: "y", ref: "v1" }, suggestion: { mode: "offered", writingId: null, offers: {}, applied: [] } }, [{ kind: "IMAGE", ref: "a", isThumbnail: true, slot: null }]);
    expect(added.map((m) => `${m.kind}:${m.ref}`)).toEqual(["IMAGE:a", "IMAGE:f1", "VIDEO:v1"]);
    expect(added.filter((m) => m.isThumbnail)).toHaveLength(1);
  });
});

describe("A10 and the team's twin", () => {
  it("the privacy page names videos, as its own paragraph after the voice one (A10, R10)", async () => {
    const { STORE_POLICIES_COPY } = await import("@/components/support/support-copy");
    const { readFileSync } = await import("node:fs");
    expect(STORE_POLICIES_COPY.videoNotice).toContain("If you add a video to write your listing, it is sent to our AI provider to be read.");
    expect(STORE_POLICIES_COPY.videoNotice).toContain("delete it once it has been read");
    const page = readFileSync("src/components/support/store-policies.tsx", "utf8");
    expect(page.indexOf("STORE_POLICIES_COPY.videoNotice")).toBeGreaterThan(page.indexOf("STORE_POLICIES_COPY.voiceNotice"));
  });

  it("the team's use goes to the admin twin of the route, the shop's to its own (D10)", async () => {
    const seen: string[] = [];
    vi.resetModules();
    vi.doMock("@/lib/api-client", async (original) => ({ ...(await original<object>()), apiRequest: async (url: string) => void seen.push(url) }));
    const { videoApiClient } = await import("@/components/listing/video/videoApiClient");
    await videoApiClient.use("org-1", "p1", "r1", { frames: [], text: null, notes: "" }, true);
    await videoApiClient.use("org-1", "p1", "r1", { frames: [], text: null, notes: "" }, false);
    expect(seen).toEqual(["/api/admin/products/p1/video-reads/r1/use", "/api/org/org-1/products/p1/video-reads/r1/use"]);
    vi.doUnmock("@/lib/api-client");
  });
});
