import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STORE_POLICIES_COPY as C } from "@/components/support/support-copy";

const page = readFileSync("src/components/support/store-policies.tsx", "utf8");
const at = (key: string) => page.indexOf(`STORE_POLICIES_COPY.${key}`);

describe("the AI privacy notices follow Google's paid terms (Q46, 2026-12-23)", () => {
  it("names Google (Gemini) in the share-data list, before the three notices", () => {
    expect(C.googleGeminiWrite).toContain("Google (Gemini)");
    expect(at("googleGeminiWrite")).toBeGreaterThan(at("weShareDataOnly"));
    expect(at("googleGeminiWrite")).toBeLessThan(at("writingNotice"));
  });
  it("renders writing, voice, then video, after the list", () => {
    expect(at("writingNotice")).toBeGreaterThan(at("hostingImageStorageAbuse"));
    expect(at("voiceNotice")).toBeGreaterThan(at("writingNotice"));
    expect(at("videoNotice")).toBeGreaterThan(at("voiceNotice"));
  });
  it("claims no training, a limited-time misuse log, and nothing Google does not promise", () => {
    expect(C.writingNotice).toContain("train or improve");
    expect(C.writingNotice).toContain("limited time");
    expect(C.writingNotice).not.toContain("show them to anyone else");
    for (const n of [C.voiceNotice, C.videoNotice]) {
      expect(n).toContain("train or improve");
      expect(n).toContain("limited time");
    }
  });
  it("dates the policies page 2026-12-23", () => {
    const src = readFileSync("src/app/(main)/policies/page.tsx", "utf8");
    expect(src).toContain('UPDATED_ON = "23 December 2026"');
  });
});
