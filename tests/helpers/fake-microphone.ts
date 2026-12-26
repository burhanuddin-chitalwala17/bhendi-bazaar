/**
 * A stand-in for the phone's microphone and MediaRecorder, for the voice tests: nothing here touches a real device. What only a
 * phone can confirm is the real audio, the browser's prompt and both audio types (handoff/voice-input-u4.md).
 */
import { vi } from "vitest";

export class FakeRecorder {
  /** The audio types this "phone" can record; a test narrows or widens it (Safari: only mp4). */
  static types = new Set(["audio/webm;codecs=opus"]);
  static isTypeSupported = (type: string) => FakeRecorder.types.has(type);
  state: "inactive" | "recording" = "inactive";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(public stream: unknown, public options: { mimeType: string }) {}
  start() { this.state = "recording"; }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["voice"]) });
    this.onstop?.();
  }
}

/** What a test calls to end the microphone's track, as a phone call does (an interruption keeps the recording). */
export const track = { ended: null as (() => void) | null };
export const stream = { getTracks: () => [{ stop: vi.fn() }], getAudioTracks: () => [{ addEventListener: (_: string, cb: () => void) => (track.ended = cb) }] };

/** Installs the fake; `microphone.next` decides what the next `getUserMedia` does (allow by default). */
export const microphone = { next: (async () => stream) as () => Promise<unknown> };

export function installMicrophone() {
  microphone.next = async () => stream;
  FakeRecorder.types = new Set(["audio/webm;codecs=opus"]);
  track.ended = null;
  vi.stubGlobal("MediaRecorder", FakeRecorder);
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: () => microphone.next() } });
  vi.stubGlobal("AudioContext", class { constructor() { throw new Error("no audio context in jsdom"); } });
}

export const blocked = () => Promise.reject(Object.assign(new Error("no"), { name: "NotAllowedError" }));
