/**
 * The microphone in the notes box (voice-input U3: V1-V4 in the form). MediaRecorder, the microphone, IndexedDB and the
 * routes are stubbed: what only a phone can confirm is the real microphone, the browser's prompt and both audio types.
 * Each test name carries the acceptance id it closes.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { ApiError } from "@/lib/api-error";
import { OFFLINE_MESSAGE } from "@/lib/api-client";
import { createVoiceStore, memoryVoiceBackend } from "@/lib/offline/draft-store";
import type { VoiceNoteDTO } from "@server/content/voice/voice.types";
import { VOICE_COPY } from "@/components/listing/voice/voice-copy";
import { blocked, FakeRecorder, installMicrophone, microphone, stream, track } from "../helpers/fake-microphone";

const router = { push: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
let signedIn = "user-1";
vi.mock("@/components/listing/voice/useSignedInUser", () => ({ useSignedInUserId: () => signedIn }));

const calls: string[] = [];
let stateReplies: Array<Partial<VoiceNoteDTO>> = [];
let createError: Error | null = null;
const note = (over: Partial<VoiceNoteDTO> = {}): VoiceNoteDTO => ({ id: "n1", box: "NOTES", factKey: null, state: "QUEUED", failure: null, ...over });
let delivery = { delivered: true, text: "ek sundar kurta", numbers: [], partial: false, contactHeard: false };
let waiting: VoiceNoteDTO[] = [];
vi.mock("@/components/listing/voice/voiceApiClient", () => ({
  voiceApiClient: {
    create: vi.fn(async (...args: unknown[]) => {
      calls.push(`create:${JSON.stringify(args[2])}`);
      if (createError) throw createError;
      return { noteId: "n1", uploadUrl: "https://private.example/put", contentType: "audio/webm", expiresInSeconds: 600, maxBytes: 3_000_000 };
    }),
    upload: vi.fn(async () => void calls.push("upload")),
    uploaded: vi.fn(async () => (calls.push("uploaded"), note())),
    state: vi.fn(async () => {
      calls.push("state");
      return note(stateReplies.shift() ?? { state: "DONE" });
    }),
    delivered: vi.fn(async () => (calls.push("delivered"), delivery)),
    undelivered: vi.fn(async () => waiting),
  },
}));

const { useVoiceBox } = await import("@/components/listing/voice/useVoiceBox");
const { VoiceBox } = await import("@/components/listing/voice/VoiceBox");
const { appendWords } = await import("@/components/listing/voice/voice-text");

let ensure: () => Promise<{ kind: "ready"; id: string } | { kind: "offline" } | { kind: "blocked" }> = async () => ({ kind: "ready", id: "p1" });
let store = createVoiceStore(memoryVoiceBackend());
let online = true;
let usage: Parameters<typeof useVoiceBox>[0]["usage"] = null;
let othersRefused: boolean | null = null;

function Harness({ start = "", box = "NOTES", factKey = null }: { start?: string; box?: "NOTES" | "ANSWER"; factKey?: string | null }) {
  const [value, setValue] = useState(start);
  const voice = useVoiceBox({ orgId: "org-1", team: false, online, enabled: true, box, factKey, productId: "p1", value, ensure, usage, store, onWords: (text) => setValue((typed) => appendWords(typed, text)) });
  return (
    <div>
      <VoiceBox voice={voice} value={value} onChange={setValue} label="Notes" />
      <button type="button" onClick={() => (othersRefused = voice.guardOthers())}>other action</button>
    </div>
  );
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  calls.length = 0;
  stateReplies = [];
  createError = null;
  waiting = [];
  delivery = { delivered: true, text: "ek sundar kurta", numbers: [], partial: false, contactHeard: false };
  ensure = async () => ({ kind: "ready", id: "p1" });
  store = createVoiceStore(memoryVoiceBackend());
  online = true;
  usage = null;
  signedIn = "user-1";
  othersRefused = null;
  installMicrophone();
  FakeRecorder.types = new Set(["audio/webm;codecs=opus", "audio/mp4"]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const mic = () => screen.getByRole("button", { name: VOICE_COPY.speak });
const startRecording = async () => {
  await act(async () => void fireEvent.click(mic()));
  await screen.findByRole("button", { name: VOICE_COPY.send });
};
const sendIt = async () => {
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: VOICE_COPY.send })));
};
const settle = async (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe("the microphone in the notes box (A1)", () => {
  it("is a button inside the box with the signed-off label (A1)", () => {
    render(<Harness />);
    expect(mic()).toBeInTheDocument();
  });

  it("is absent where nobody is signed in, so no note is ever kept for no one (D3)", () => {
    signedIn = "";
    render(<Harness />);
    expect(screen.queryByRole("button", { name: VOICE_COPY.speak })).toBeNull();
  });
});

describe("the box becomes the recorder (A2, A3)", () => {
  it("records in a centred pop-over with the clock, the hint, Start over and Done; the box stays under it (A2; owner 2026-12-31)", async () => {
    render(<Harness start="cotton" />);
    await startRecording();
    const pop = screen.getByRole("dialog", { name: VOICE_COPY.recordingTitle });
    expect(within(pop).getByText(VOICE_COPY.listening("0:00"))).toBeInTheDocument();
    expect(within(pop).getByText(VOICE_COPY.hint)).toBeInTheDocument();
    expect(within(pop).getByRole("button", { name: /Start over/ })).toBeInTheDocument();
    expect(within(pop).getByRole("button", { name: VOICE_COPY.send })).toBeInTheDocument();
  });

  it("sends the note and lands the words after what was typed, marked 'From your voice' (A2)", async () => {
    stateReplies = [{ state: "WRITING" }, { state: "DONE" }];
    render(<Harness start="cotton kurta" />);
    await startRecording();
    await sendIt();
    expect(screen.getByText(VOICE_COPY.writing)).toBeInTheDocument();
    await settle(2_500);
    await waitFor(() => expect(screen.getByLabelText("Notes")).toHaveValue("cotton kurta\nek sundar kurta"));
    expect(screen.getByText(VOICE_COPY.fromVoice)).toBeInTheDocument();
    expect(screen.getByText(VOICE_COPY.writtenFromVoice)).toBeInTheDocument();
    expect(calls.filter((c) => !c.startsWith("create:") && c !== "state")).toEqual(["upload", "uploaded", "delivered"]);
    expect(calls.find((c) => c.startsWith("create:"))).toContain('"mime":"audio/webm"');
  });

  it("adds the partial line when only some was made out (V3 Partial)", async () => {
    delivery = { ...delivery, partial: true };
    render(<Harness />);
    await startRecording();
    await sendIt();
    await settle(100);
    expect(await screen.findByText(VOICE_COPY.partial)).toBeInTheDocument();
  });

  it("the bin discards the note and brings the box back as it was, with no call made (A3)", async () => {
    render(<Harness start="typed before" />);
    await startRecording();
    fireEvent.click(screen.getByRole("button", { name: VOICE_COPY.startOver }));
    await waitFor(() => expect(screen.getByLabelText("Notes")).toHaveValue("typed before"));
    expect(calls).toEqual([]);
  });

  it("at 1:45 says 15 seconds left, and at two minutes sends itself and says so (A3)", async () => {
    stateReplies = Array.from({ length: 5 }, () => ({ state: "WRITING" as const }));
    render(<Harness />);
    await startRecording();
    await settle(105_500);
    expect(screen.getByText(VOICE_COPY.secondsLeft, { selector: "p.text-warning" })).toBeInTheDocument();
    await settle(15_000);
    expect(screen.getByText(VOICE_COPY.limitSent)).toBeInTheDocument();
    expect(calls.some((c) => c.startsWith("create:"))).toBe(true);
  });

  it("says nothing of the limit for a note the person sent (A3)", async () => {
    render(<Harness />);
    await startRecording();
    await sendIt();
    expect(screen.queryByText(VOICE_COPY.limitSent)).toBeNull();
  });

  it("keeps what it has when the screen is left, offering the bin or the arrow (Q10)", async () => {
    render(<Harness />);
    await startRecording();
    await settle(3_000);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    expect(await screen.findByText(/^Recording stopped at 0:0\d\.$/)).toBeInTheDocument();
    expect(calls).toEqual([]);
    vi.restoreAllMocks();
  });

  it("keeps what it has when the microphone drops, in its own words (V2 Retryable)", async () => {
    render(<Harness />);
    await startRecording();
    await settle(2_000);
    await act(async () => void track.ended?.());
    expect(await screen.findByText(/^The microphone stopped at 0:0\d\.$/)).toBeInTheDocument();
  });

  it("says it cannot hear after five seconds of silence only when a meter exists - never invented without one (V2 Empty)", async () => {
    render(<Harness />);
    await startRecording();
    await settle(6_000);
    expect(screen.queryByText(VOICE_COPY.cantHear)).toBeNull();
  });

  it("while recording, the pop-over is the only thing on screen: nothing behind it can be tapped (Q19)", async () => {
    render(<Harness />);
    await startRecording();
    expect(screen.getByRole("dialog", { name: VOICE_COPY.recordingTitle })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "other action" })).toBeNull();
  });

  it("lets other actions through when not recording (Q19)", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "other action" }));
    expect(othersRefused).toBe(false);
  });

  it("asks 'Discard your voice note?' when a link to another page is followed mid-recording, and goes on Discard (Q10)", async () => {
    render(
      <>
        <a href="/elsewhere">away</a>
        <Harness />
      </>,
    );
    await startRecording();
    fireEvent.click(screen.getByText("away"));
    expect(await screen.findByText(VOICE_COPY.discardTitle)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: VOICE_COPY.keepRecording }));
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("away"));
    fireEvent.click(await screen.findByRole("button", { name: VOICE_COPY.discard }));
    expect(router.push).toHaveBeenCalledWith("/elsewhere");
  });

  it("falls to MP4 where WebM is not supported, and sends that type (D3)", async () => {
    FakeRecorder.types = new Set(["audio/mp4"]);
    render(<Harness />);
    await startRecording();
    await sendIt();
    expect(calls.find((c) => c.startsWith("create:"))).toContain('"mime":"audio/mp4"');
    FakeRecorder.types = new Set(["audio/webm;codecs=opus", "audio/mp4"]);
  });
});

describe("the microphone is never left open (review)", () => {
  it("a stream that arrives after the box is gone is stopped (Q10)", async () => {
    const stop = vi.fn();
    let grant: (value: unknown) => void = () => undefined;
    microphone.next = () => new Promise((resolve) => (grant = resolve));
    const view = render(<Harness />);
    fireEvent.click(mic());
    await screen.findByText(VOICE_COPY.starting);
    view.unmount();
    await act(async () => grant({ getTracks: () => [{ stop }], getAudioTracks: () => [] }));
    expect(stop).toHaveBeenCalled();
  });

  it("a recorder that cannot be made releases the microphone it was given (D3)", async () => {
    const stop = vi.fn();
    microphone.next = async () => ({ getTracks: () => [{ stop }], getAudioTracks: () => [] });
    vi.stubGlobal("MediaRecorder", Object.assign(class { constructor() { throw new Error("no recorder"); } }, { isTypeSupported: () => true }));
    render(<Harness />);
    await act(async () => void fireEvent.click(mic()));
    await waitFor(() => expect(stop).toHaveBeenCalled());
  });
});

describe("a held note is never overwritten (Q14, Q16)", () => {
  it("while a note waits offline the microphone says the last note is still on its way, and records nothing", async () => {
    online = false;
    render(<Harness />);
    await startRecording();
    await sendIt();
    await screen.findByText(VOICE_COPY.offline);
    fireEvent.click(mic());
    expect(await screen.findByText(VOICE_COPY.stillWriting)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: VOICE_COPY.send })).toBeNull();
  });
});

describe("the microphone that will not start (V1, D8 one line until U4's sheet)", () => {
  it("a blocked microphone says so, with Try again and Type instead (A8's line)", async () => {
    microphone.next = blocked;
    render(<Harness />);
    await act(async () => void fireEvent.click(mic()));
    expect(await screen.findByText(new RegExp(VOICE_COPY.blocked.replace(/\./g, "\\.")))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: VOICE_COPY.typeInstead }));
    expect(screen.queryByText(new RegExp(VOICE_COPY.blocked.slice(0, 20)))).toBeNull();
  });

  it("a busy microphone says another app has it, and Try again starts it (V1 Retryable)", async () => {
    microphone.next = vi.fn().mockRejectedValueOnce(Object.assign(new Error("busy"), { name: "NotReadableError" })).mockResolvedValue(stream);
    render(<Harness />);
    await act(async () => void fireEvent.click(mic()));
    expect(await screen.findByText(VOICE_COPY.micBusy)).toBeInTheDocument();
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: VOICE_COPY.tryAgain })));
    expect(await screen.findByRole("button", { name: VOICE_COPY.send })).toBeInTheDocument();
  });

  it("a browser that cannot record says so (V1 Terminal)", async () => {
    vi.stubGlobal("MediaRecorder", undefined);
    render(<Harness />);
    await act(async () => void fireEvent.click(mic()));
    expect(await screen.findByText(VOICE_COPY.micUnsupported)).toBeInTheDocument();
  });
});

describe("what the box says when the words cannot be read (V1 Refused, Q8)", () => {
  it("the paused month is said in the box's own words, then 'You can still type' (A11's line)", async () => {
    usage = { today: 0, thisMonth: 0, dailyLimit: 50, monthlyLimit: 150, dayLeft: 50, monthLeft: 150, left: 50, limitedBy: "day", showCount: false, standing: { reason: "CEILING", until: "2027-01-01T00:00:00.000Z" } };
    render(<Harness />);
    fireEvent.click(mic());
    expect(await screen.findByText(/Write it for me is paused until 1 January\. You can still type, or use your keyboard's own microphone\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: VOICE_COPY.send })).toBeNull();
  });

  it("another note still being written out is waited for, never doubled (Q16)", async () => {
    stateReplies = Array.from({ length: 5 }, () => ({ state: "WRITING" as const }));
    render(<Harness />);
    await startRecording();
    await sendIt();
    fireEvent.click(mic());
    expect(await screen.findByText(VOICE_COPY.stillWriting)).toBeInTheDocument();
    expect(calls.filter((c) => c.startsWith("create:"))).toHaveLength(1);
  });
});

describe("a note that goes wrong (V3)", () => {
  it("past ten seconds says it is slow and that leaving is safe, until the job answers (V3 Slow)", async () => {
    stateReplies = Array.from({ length: 20 }, () => ({ state: "WRITING" as const }));
    render(<Harness />);
    await startRecording();
    await sendIt();
    await settle(11_000);
    expect(screen.getByText(VOICE_COPY.stillWritingSlow)).toBeInTheDocument();
  });

  it("nothing heard: its words, Try again and Type instead, and the recording is gone from the phone (Q14)", async () => {
    stateReplies = [{ state: "FAILED_FINAL", failure: "NOTHING_HEARD" }];
    render(<Harness />);
    await startRecording();
    await sendIt();
    expect(await screen.findByText(VOICE_COPY.nothingHeard)).toBeInTheDocument();
    expect(await store.get("user-1", "p1", "NOTES", null)).toBeUndefined();
  });

  it("too noisy has its own words (V3 Terminal)", async () => {
    stateReplies = [{ state: "FAILED_FINAL", failure: "TOO_NOISY" }];
    render(<Harness />);
    await startRecording();
    await sendIt();
    expect(await screen.findByText(VOICE_COPY.tooNoisy)).toBeInTheDocument();
  });

  it("a passing failure offers Try again, which sends the phone's own copy as a new note (Q16)", async () => {
    stateReplies = [{ state: "FAILED_PASSING" }, { state: "DONE" }];
    render(<Harness />);
    await startRecording();
    await sendIt();
    expect(await screen.findByText(VOICE_COPY.couldNot)).toBeInTheDocument();
    expect((await store.get("user-1", "p1", "NOTES", null))?.failed).toBe(true);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: VOICE_COPY.tryAgain })));
    await settle(100);
    await waitFor(() => expect(screen.getByLabelText("Notes")).toHaveValue("ek sundar kurta"));
    expect(calls.filter((c) => c.startsWith("create:"))).toHaveLength(2);
  });

  it("a limit between recording and sending shows the server's words and deletes the recording from the phone (V3 Refused)", async () => {
    createError = new ApiError("You've used today's 50. More from midnight.", 429, [{ path: "reason", message: "PAUSED" }]);
    render(<Harness />);
    await startRecording();
    await sendIt();
    expect(await screen.findByText(/You've used today's 50\. More from midnight\./)).toBeInTheDocument();
    expect(await store.get("user-1", "p1", "NOTES", null)).toBeUndefined();
  });
});

describe("offline and the phone's own copy (A9)", () => {
  it("offline at send: saved on the phone with the signed-off line, and no call is made (A9)", async () => {
    online = false;
    render(<Harness />);
    await startRecording();
    await sendIt();
    expect(await screen.findByText(VOICE_COPY.offline)).toBeInTheDocument();
    expect(calls).toEqual([]);
    expect(await store.get("user-1", "p1", "NOTES", null)).toBeDefined();
  });

  it("when the connection returns the kept note is sent by itself and its words land (A9)", async () => {
    online = false;
    const view = render(<Harness />);
    await startRecording();
    await sendIt();
    await screen.findByText(VOICE_COPY.offline);
    online = true;
    view.rerender(<Harness />);
    await settle(100);
    await waitFor(() => expect(screen.getByLabelText("Notes")).toHaveValue("ek sundar kurta"));
    expect(calls.some((c) => c.startsWith("create:"))).toBe(true);
  });

  it("a connection lost mid-send keeps the note and says so, rather than failing (A9)", async () => {
    createError = new ApiError(OFFLINE_MESSAGE, 0);
    render(<Harness />);
    await startRecording();
    await sendIt();
    expect(await screen.findByText(VOICE_COPY.offline)).toBeInTheDocument();
    expect(await store.get("user-1", "p1", "NOTES", null)).toBeDefined();
  });

  it("a product with no draft yet keeps the note under the shop and tells the person what it waits for (D3)", async () => {
    ensure = async () => ({ kind: "blocked" });
    render(<Harness />);
    await startRecording();
    await sendIt();
    expect(await screen.findByText(VOICE_COPY.waitingForDraft)).toBeInTheDocument();
    expect(calls).toEqual([]);
  });

  it("words written out while the page was away are delivered when the product is opened (Q17)", async () => {
    waiting = [note({ state: "DONE" })];
    render(<Harness start="typed" />);
    await waitFor(() => expect(screen.getByLabelText("Notes")).toHaveValue("typed\nek sundar kurta"));
    expect(calls).toContain("delivered");
  });

  it("with nobody signed in nothing is asked of the server or delivered (Q11)", async () => {
    signedIn = "";
    waiting = [note({ state: "DONE" })];
    render(<Harness />);
    await settle(100);
    expect(calls).toEqual([]);
  });

  it("a note left on the phone by someone else is not sent as this user (Q11)", async () => {
    await store.put({ userId: "someone-else", productId: "p1", box: "NOTES", factKey: null, blob: new Blob(["x"]), mime: "audio/webm", durationMs: 1000 });
    render(<Harness />);
    await settle(100);
    expect(calls.filter((c) => c.startsWith("create:"))).toHaveLength(0);
  });
});

describe("a card that changes question while its note is being written out (voice-input review)", () => {
  it("the note stays on the phone under its own question and is delivered when that question is on screen again", async () => {
    stateReplies = [{ state: "WRITING" }];
    const view = render(<Harness box="ANSWER" factKey="fit" />);
    await startRecording();
    await sendIt();
    await screen.findByText(VOICE_COPY.writing);
    // The card shows another question: its box is gone (the poll stops), the note is not.
    view.unmount();
    expect(await store.get("user-1", "p1", "ANSWER", "fit")).toBeDefined();
    stateReplies = [];
    render(<Harness box="ANSWER" factKey="fit" />);
    await waitFor(() => expect(screen.getByLabelText("Notes")).toHaveValue("ek sundar kurta"));
    expect(calls).toContain("delivered");
    expect(await store.get("user-1", "p1", "ANSWER", "fit")).toBeUndefined();
  });
});
