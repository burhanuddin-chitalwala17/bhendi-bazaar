/**
 * The phone's side of a video (video-input U4): the checks before anything leaves it (A1), the data line (A2), the part sender's
 * resume and retries (A2), the device store (A2) and the compression's fallbacks. Real encoding cannot run here: the package is a stub.
 */
import { describe, expect, it, vi } from "vitest";
import { checkFile, checkLength, clockOf, estimateMb, mimeOf, minutesLeft, secondsUp, VIDEO_PROBLEM } from "@/components/listing/video/video-checks";
import { PART_RETRY_DELAYS_MS, partSize, SENT, sendParts, type PartDeps } from "@/components/listing/video/video-uploader";
import { shrinkVideo, type MediaTools } from "@/components/listing/video/useVideoShrink";
import { createVideoStore, memoryVideoBackend, VIDEO_KEEP_MS } from "@/lib/offline/video-store";

const file = (over: Partial<{ type: string; name: string; size: number }> = {}) => ({ type: "video/mp4", name: "a.mp4", size: 10, ...over });
const MB = 1024 * 1024;

describe("the checks on the phone, before any upload (A1)", () => {
  it("refuses a file that is not a video, by type and by name", () => {
    expect(checkFile(file({ type: "image/png", name: "a.png" }))).toBe(VIDEO_PROBLEM.NOT_VIDEO);
    expect(checkFile(file({ type: "", name: "clip.MOV" }))).toBeNull();
    expect(mimeOf(file({ type: "", name: "clip.mov" }))).toBe("video/quicktime");
    expect(mimeOf(file({ type: "video/mp4; codecs=avc1", name: "x" }))).toBe("video/mp4");
  });

  it("refuses 200 MB and over by size, and takes exactly 200 MB", () => {
    expect(checkFile(file({ size: 200 * MB + 1 }))).toBe(VIDEO_PROBLEM.TOO_BIG);
    expect(checkFile(file({ size: 200 * MB }))).toBeNull();
  });

  it("rounds the length up: 90.4 s reads 1:31 and is refused, 90 s is taken, 2:00 is refused", () => {
    expect(clockOf(90_400)).toBe("1:31");
    expect(checkLength(90_400)).toBe(VIDEO_PROBLEM.TOO_LONG);
    expect(checkLength(90_000)).toBeNull();
    expect(checkLength(120_000)).toBe(VIDEO_PROBLEM.TOO_LONG);
    expect(clockOf(42_000)).toBe("0:42");
    expect(secondsUp(1)).toBe(1);
  });
});

describe("the data line (A2)", () => {
  it("is the length times the made-smaller rate, never more than the file, and the file's own size where it cannot be made smaller", () => {
    expect(estimateMb(60_000, 500 * MB, true)).toBe(Math.round(((2_000_000 + 96_000) * 60) / 8 / MB));
    expect(estimateMb(60_000, 5 * MB, true)).toBe(5);
    expect(estimateMb(60_000, 50 * MB, false)).toBe(50);
  });

  it("says minutes left only once the rate is known and a minute or more remains", () => {
    expect(minutesLeft(10 * MB, 0)).toBeNull();
    expect(minutesLeft(MB, MB)).toBeNull();
    expect(minutesLeft(300 * MB, 1 * MB)).toBe(5);
  });
});

function deps(over: Partial<PartDeps> = {}) {
  const sent: number[] = [];
  const base: PartDeps = {
    links: async (n) => ({ links: [{ partNumber: n, url: `https://store/${n}` }], received: [], restarted: false }) as never,
    put: async (url) => void sent.push(Number(url.split("/").pop())),
    online: () => true,
    waitOnline: async () => undefined,
    sleep: async () => undefined,
    cancelled: () => false,
    onProgress: () => undefined,
    onPaused: () => undefined,
    ...over,
  };
  return { base, sent };
}
const blob = (bytes: number) => new Blob([new Uint8Array(bytes)]);

describe("the part sender resumes and retries (A2)", () => {
  it("sends every part in order, the last the shorter", async () => {
    const { base, sent } = deps();
    expect(await sendParts(blob(25), 10, base)).toBe(SENT.DONE);
    expect(sent).toEqual([1, 2, 3]);
    expect(partSize(3, 25, 10)).toBe(5);
  });

  it("does not send a part the store already holds at its full size", async () => {
    const { base, sent } = deps({
      links: async (n) => ({ links: [{ partNumber: n, url: `https://store/${n}` }], received: [{ partNumber: 1, size: 10 }], restarted: false }) as never,
    });
    expect(await sendParts(blob(25), 10, base)).toBe(SENT.DONE);
    expect(sent).toEqual([2, 3]);
  });

  it("starts again from the first part when the bucket threw the upload away", async () => {
    let restartedOnce = false;
    const { base, sent } = deps({
      links: async (n) => {
        const restarted = n === 2 && !restartedOnce;
        if (restarted) restartedOnce = true;
        return { links: [{ partNumber: n, url: `https://store/${n}` }], received: [], restarted } as never;
      },
    });
    expect(await sendParts(blob(25), 10, base)).toBe(SENT.DONE);
    expect(sent).toEqual([1, 1, 2, 3]);
  });

  it("gives up when the bucket keeps throwing the upload away, instead of looping", async () => {
    const { base } = deps({
      links: async (n) => ({ links: [{ partNumber: n, url: `https://store/${n}` }], received: [], restarted: n === 2 }) as never,
    });
    expect(await sendParts(blob(25), 10, base)).toBe(SENT.FAILED);
  });

  it("ends at once when the read is no longer waiting for parts (409), without waiting out three tries", async () => {
    const waits: number[] = [];
    const { base } = deps({
      links: async () => {
        throw Object.assign(new Error("gone"), { status: 409 });
      },
      sleep: async (ms) => void waits.push(ms),
    });
    expect(await sendParts(blob(5), 10, base)).toBe(SENT.REFUSED);
    expect(waits).toEqual([]);
  });

  it("tries a part three times with growing waits, then fails", async () => {
    const waits: number[] = [];
    const put = vi.fn(async () => {
      throw new Error("no");
    });
    const { base } = deps({ put, sleep: async (ms) => void waits.push(ms) });
    expect(await sendParts(blob(5), 10, base)).toBe(SENT.FAILED);
    expect(put).toHaveBeenCalledTimes(4);
    expect(waits).toEqual([...PART_RETRY_DELAYS_MS]);
  });

  it("waits for the connection without using a try, and says it is paused (A2)", async () => {
    let online = false;
    const paused: boolean[] = [];
    const { base, sent } = deps({
      online: () => online,
      waitOnline: async () => void (online = true),
      onPaused: (p) => void paused.push(p),
    });
    expect(await sendParts(blob(5), 10, base)).toBe(SENT.DONE);
    expect(paused).toEqual([true, false]);
    expect(sent).toEqual([1]);
  });

  it("a part cut off by the connection going does not use up a try (A2)", async () => {
    let online = true;
    let first = true;
    const { base, sent } = deps({
      online: () => online,
      waitOnline: async () => void (online = true),
      put: async (url) => {
        if (first) {
          first = false;
          online = false;
          throw new Error("cut off");
        }
        sent.push(Number(url.split("/").pop()));
      },
    });
    expect(await sendParts(blob(5), 10, base, [])).toBe(SENT.DONE);
    expect(sent).toEqual([1]);
  });

  it("stops when cancelled and sends nothing more", async () => {
    let calls = 0;
    const { base, sent } = deps({ cancelled: () => calls++ > 1 });
    expect(await sendParts(blob(25), 10, base)).toBe(SENT.CANCELLED);
    expect(sent.length).toBeLessThan(3);
  });
});

describe("the video waits on the phone (A2)", () => {
  const video = (over = {}) => ({ userId: "u1", productId: "p1", blob: new Blob(["x"]), mime: "video/mp4", durationMs: 1000, showToBuyers: false, askId: "a1", ...over });

  it("keeps it for the same person, keeps its read id, and gives it to nobody else", async () => {
    let now = 1_000;
    const store = createVideoStore(memoryVideoBackend(), () => now);
    await store.put(video());
    await store.patch("u1", "p1", { readId: "r1" });
    expect((await store.get("u1", "p1"))?.readId).toBe("r1");
    expect(await store.get("u2", "p1")).toBeUndefined();
    now += 5;
    expect(await store.get("u1", "p1")).toBeUndefined();
  });

  it("drops a file older than seven days", async () => {
    let now = 0;
    const store = createVideoStore(memoryVideoBackend(), () => now);
    await store.put(video());
    now = VIDEO_KEEP_MS + 1;
    expect(await store.get("u1", "p1")).toBeUndefined();
  });

  it("clearAll empties it whoever's it was (sign-out)", async () => {
    const backend = memoryVideoBackend();
    const store = createVideoStore(backend);
    await store.put(video());
    await store.put(video({ userId: "u2" }));
    await store.clearAll();
    expect(await backend.all()).toEqual([]);
  });
});

describe("making it smaller (D2)", () => {
  const picked = new File([new Uint8Array(1000)], "a.mov", { type: "video/quicktime" });

  it("sends the file as picked where the browser cannot encode", async () => {
    const tools = vi.fn();
    const out = await shrinkVideo(picked, tools as never);
    expect(out).toMatchObject({ blob: picked, shrunk: false });
    expect(tools).not.toHaveBeenCalled();
  });

  it("sends the file as picked when the package throws, and when the result is no smaller", async () => {
    vi.stubGlobal("VideoEncoder", class {});
    try {
      expect((await shrinkVideo(picked, async () => Promise.reject(new Error("load")))).shrunk).toBe(false);
      const same = (size: number) =>
        (async () => {
          const target = { buffer: new ArrayBuffer(size) };
          return {
            canEncodeVideo: async () => true,
            canEncodeAudio: async () => true,
            ALL_FORMATS: [],
            Input: class { getPrimaryVideoTrack = async () => ({ displayWidth: 1280, displayHeight: 720 }); },
            BlobSource: class {},
            BufferTarget: class { buffer = target.buffer; },
            Output: class {},
            Mp4OutputFormat: class {},
            Conversion: { init: async () => ({ isValid: true, execute: async () => undefined, cancel: async () => undefined }) },
          } as unknown as MediaTools;
        });
      expect((await shrinkVideo(picked, same(2000))).shrunk).toBe(false);
      const small = await shrinkVideo(picked, same(400));
      expect(small).toMatchObject({ shrunk: true, mime: "video/mp4" });
      expect(small.blob.size).toBe(400);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("making it smaller: what is asked of the encoder, and the overall limit (D2, U4 review)", () => {
  const picked = new File([new Uint8Array(1000)], "a.mov", { type: "video/quicktime" });
  const toolsWith = (conversion: { isValid: boolean; execute: () => Promise<void>; cancel: () => Promise<void> }, track = { displayWidth: 1080, displayHeight: 1920 }, seen: { init?: Record<string, unknown> } = {}) =>
    (async () => ({
      canEncodeVideo: async () => true,
      canEncodeAudio: async () => true,
      ALL_FORMATS: [],
      Input: class { getPrimaryVideoTrack = async () => track; },
      BlobSource: class {},
      BufferTarget: class { buffer = new ArrayBuffer(400); },
      Output: class {},
      Mp4OutputFormat: class {},
      Conversion: { init: async (options: Record<string, unknown>) => ((seen.init = options), conversion) },
    }) as unknown as MediaTools);

  it("asks for H.264 at 2 Mbit/s, scaled to a 720 short side, with AAC sound", async () => {
    vi.stubGlobal("VideoEncoder", class {});
    try {
      const seen: { init?: Record<string, unknown> } = {};
      await shrinkVideo(picked, toolsWith({ isValid: true, execute: async () => undefined, cancel: async () => undefined }, { displayWidth: 1080, displayHeight: 1920 }, seen));
      expect(seen.init?.video).toEqual({ codec: "avc", bitrate: 2_000_000, width: 720 });
      expect(seen.init?.audio).toEqual({ codec: "aac", bitrate: 96_000 });
      const landscape: { init?: Record<string, unknown> } = {};
      await shrinkVideo(picked, toolsWith({ isValid: true, execute: async () => undefined, cancel: async () => undefined }, { displayWidth: 1920, displayHeight: 1080 }, landscape));
      expect(landscape.init?.video).toEqual({ codec: "avc", bitrate: 2_000_000, height: 720 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("a conversion that never finishes is given up on and the file goes as picked", async () => {
    vi.stubGlobal("VideoEncoder", class {});
    try {
      const cancel = vi.fn(async () => undefined);
      const out = await shrinkVideo(picked, toolsWith({ isValid: true, execute: () => new Promise<void>(() => undefined), cancel }), undefined, 20);
      expect(out).toMatchObject({ blob: picked, shrunk: false });
      expect(cancel).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("the compression package stays on the phone, loaded on demand (D2)", () => {
  it("is named only by useVideoShrink, and only through a dynamic import", async () => {
    const { execSync } = await import("node:child_process");
    const files = execSync("grep -rl mediabunny src server || true", { encoding: "utf8" }).split("\n").filter(Boolean);
    expect(files).toEqual(["src/components/listing/video/useVideoShrink.ts"]);
    const { readFileSync } = await import("node:fs");
    const text = readFileSync(files[0]!, "utf8");
    expect(text).not.toMatch(/^import[^\n]*mediabunny/m);
    expect(text).toMatch(/import\(\s*["']mediabunny["']\s*\)/);
  });
});
