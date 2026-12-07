/**
 * The WhatsApp Status plug (social-selling/whatsapp-status-kit unit 1; D1, D2, D4, Q2, Q7): needs no
 * connection, makes each picture a 1080×1920 JPEG with the whole picture on white, hands the destination over
 * as Ready, and fails with our words when a picture is gone. "Not posted" is derived from time.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

const catalog = {
  assetDetail: vi.fn(),
  findRendition: vi.fn(),
  describeForRendition: vi.fn(),
  readImageBytes: vi.fn(),
  registerDerivedBytes: vi.fn(),
};
vi.mock("@server/catalog/media-asset.service", () => ({ mediaAssetService: catalog }));

const { resetDestinationPlugs } = await import("@server/social/destinations");
resetDestinationPlugs();
const { statusHandoffPlug, STATUS_MEDIA_MISSING } = await import("@server/social/status-handoff.plug");
const { statusMissed } = await import("@server/social/post-rules");
const { NotFoundError } = await import("@server/shared/domain-error");

/** A Status keeps no container (instagram-publishing D2 is Instagram's). */
const NO_PROGRESS = { saveContainer: async () => true };

const destination = (mediaIds: string[]) => ({
  id: "d1", postId: "p1", orgId: "org", kind: "WA_STATUS" as const, caption: "New stock", mediaIds, productIds: [], fields: {}, attempt: 1, container: null,
});
const asset = (id: string, kind = "IMAGE", state = "READY") => ({ asset: { id, kind, state, renditions: [] } });

/** A landscape picture filled red, so any crop shows as missing red and any fill as white. */
const landscape = async () => await sharp({ create: { width: 1600, height: 900, channels: 3, background: "#ff0000" } }).webp({ lossless: true }).toBuffer();

describe("the Status plug", () => {
  beforeEach(() => {
    for (const fn of Object.values(catalog)) fn.mockReset();
    catalog.findRendition.mockResolvedValue(null);
    catalog.describeForRendition.mockResolvedValue({ width: 1600, height: 900, derivedFromId: null });
    catalog.registerDerivedBytes.mockImplementation(async (input: { sourceAssetId: string; fileSuffix: string }) => ({
      ref: `https://cdn.test/${input.sourceAssetId}-${input.fileSuffix}`,
    }));
  });

  it("is always available, whether or not WhatsApp is connected (spec R1, Q7)", async () => {
    expect(await statusHandoffPlug.connectionNeeded("org")).toBe(false);
    expect(statusHandoffPlug.accepts("IMAGE")).toBe(true);
    expect(statusHandoffPlug.accepts("CAROUSEL")).toBe(true);
    expect(statusHandoffPlug.accepts("REEL")).toBe(true);
    expect(statusHandoffPlug.accepts("MIXED")).toBe(false);
    expect(statusHandoffPlug.fieldsSchema.safeParse({}).success).toBe(true);
  });

  it("at its time makes the picture 1080×1920 with all of it on white, and turns Ready (spec A1, R3, Q2)", async () => {
    catalog.assetDetail.mockImplementation(async (_org: string, id: string) => asset(id));
    catalog.readImageBytes.mockResolvedValue({ bytes: await landscape(), objectKey: "k", mimeType: "image/webp" });

    expect(await statusHandoffPlug.publish(destination(["a1"]), NO_PROGRESS)).toEqual({ result: "ready" });

    const saved = catalog.registerDerivedBytes.mock.calls[0][0] as { bytes: Buffer; contentType: string; transform: unknown; sourceAssetId: string };
    expect(saved).toMatchObject({ contentType: "image/jpeg", transform: { surface: "whatsappStatus" }, sourceAssetId: "a1" });
    const meta = await sharp(saved.bytes).metadata();
    expect([meta.width, meta.height, meta.format]).toEqual([1080, 1920, "jpeg"]);
    const { data, info } = await sharp(saved.bytes).raw().toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => Array.from(data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3));
    // Plain white above and below, the whole picture across the middle edge to edge: nothing cropped off.
    for (const [r, g, b] of [at(5, 5), at(1074, 1914)]) expect(Math.min(r, g, b)).toBeGreaterThan(245);
    for (const [r, g, b] of [at(2, 960), at(1077, 960)]) expect([r > 200, g < 60, b < 60]).toEqual([true, true, true]);
  });

  it("makes every picture of a carousel, and nothing for a video (D2, Q10)", async () => {
    catalog.assetDetail.mockImplementation(async (_org: string, id: string) => asset(id, id === "v1" ? "VIDEO" : "IMAGE"));
    catalog.readImageBytes.mockResolvedValue({ bytes: await landscape(), objectKey: "k", mimeType: "image/webp" });
    expect(await statusHandoffPlug.publish(destination(["a1", "a2"]), NO_PROGRESS)).toEqual({ result: "ready" });
    expect(catalog.registerDerivedBytes.mock.calls.map((c) => (c[0] as { sourceAssetId: string }).sourceAssetId)).toEqual(["a1", "a2"]);

    catalog.registerDerivedBytes.mockClear();
    expect(await statusHandoffPlug.publish(destination(["v1"]), NO_PROGRESS)).toEqual({ result: "ready" });
    expect(catalog.registerDerivedBytes).not.toHaveBeenCalled();
  });

  it("reuses a picture already made, so a retry renders nothing twice (D2)", async () => {
    catalog.assetDetail.mockImplementation(async (_org: string, id: string) => asset(id));
    catalog.findRendition.mockResolvedValue({ ref: "https://cdn.test/made.jpg" });
    expect(await statusHandoffPlug.publish(destination(["a1"]), NO_PROGRESS)).toEqual({ result: "ready" });
    expect(catalog.readImageBytes).not.toHaveBeenCalled();
  });

  it("fails with our words, not retried, when a picture was deleted or is not ready", async () => {
    catalog.assetDetail.mockRejectedValueOnce(new NotFoundError("gone"));
    expect(await statusHandoffPlug.publish(destination(["a1"]), NO_PROGRESS)).toMatchObject({ result: "failed", code: STATUS_MEDIA_MISSING, temporary: false });
    catalog.assetDetail.mockResolvedValueOnce(asset("a1", "IMAGE", "PROCESSING"));
    expect(await statusHandoffPlug.publish(destination(["a1"]), NO_PROGRESS)).toMatchObject({ result: "failed", code: STATUS_MEDIA_MISSING, temporary: false });
  });
});

describe("a Status not posted in a day", () => {
  const due = new Date("2026-11-28T12:30:00.000Z");
  const later = (ms: number) => new Date(due.getTime() + ms);
  const DAY = 86_400_000;

  it("reads Not posted 24 hours after its time while still Ready (spec A4, R6)", () => {
    expect(statusMissed("READY", due, later(DAY - 60_000))).toBe(false);
    expect(statusMissed("READY", due, later(DAY))).toBe(true);
  });

  it("never once the shop has said it posted or skipped it", () => {
    expect(statusMissed("PUBLISHED", due, later(2 * DAY))).toBe(false);
    expect(statusMissed("SKIPPED", due, later(2 * DAY))).toBe(false);
    expect(statusMissed("READY", null, later(2 * DAY))).toBe(false);
  });
});
