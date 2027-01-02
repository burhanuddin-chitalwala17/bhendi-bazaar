// Global setup, loaded before every test file. Keep minimal — fixtures go in
// (docs/TESTING.md).
import "@testing-library/jest-dom/vitest";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// Placeholders for config read at import time. Never real secrets.
process.env.NEXTAUTH_SECRET ??= "test-secret";
// The origin is pinned, not defaulted: a cloud environment exports the real one, and links asserted in tests must not
// change with the machine they run on.
process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
process.env.NEXTAUTH_URL = "http://localhost:3000";
process.env.ENCRYPTION_KEY ??=
  "0000000000000000000000000000000000000000000000000000000000000000";
process.env.CREDENTIAL_KEYS ??= `1:${"0".repeat(64)}`;

// A dev's .env may name a fallback model; tests queue one reply per call and expect the default single model. An empty
// value wins over the .env that dotenv loads later (it never overrides) and reads as "use the default".
for (const purpose of ["LISTING_SUGGEST", "BULK_GROUP", "BULK_SUGGEST", "ANSWER_READ", "VOICE_TRANSCRIBE", "CHAT_READ", "VIDEO_READ"]) {
  process.env[`WRITING_MODEL_${purpose}`] = "";
}

// Fail loudly on network access; tests never call a live service.
vi.stubGlobal(
  "fetch",
  vi.fn(() => {
    throw new Error(
      "Unmocked fetch in a test. Mock the client explicitly — tests must not make network calls."
    );
  })
);
