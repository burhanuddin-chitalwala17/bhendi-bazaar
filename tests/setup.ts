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
process.env.CONTACT_HASH_KEY ??= "0".repeat(64);

// Fail loudly on network access; tests never call a live service.
vi.stubGlobal(
  "fetch",
  vi.fn(() => {
    throw new Error(
      "Unmocked fetch in a test. Mock the client explicitly — tests must not make network calls."
    );
  })
);
