import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ScenesCard } from "@/components/listing/chat/ScenesCard";
import { SCENES } from "@/components/listing/chat/useAutoScenes";

const run = (id: string, over: Record<string, unknown>) => ({ id, state: "ACCEPTED", proposalUrl: null, resultRef: null, ...over }) as never;
const scenes = (runs: never[]) => ({ state: SCENES.READY, runs, useBoth: vi.fn(), skip: vi.fn() }) as never;

describe("the pictures we made (auto-listing step 4)", () => {
  it("shows a kept Improve with AI picture from its result, and counts what it shows", () => {
    render(<ScenesCard scenes={scenes([run("a", { resultRef: "https://cdn/a.webp" }), run("b", { resultRef: "https://cdn/b.webp" })])} />);
    expect(screen.getAllByRole("img")).toHaveLength(2);
    expect(screen.getByRole("heading", { name: "2 pictures we made for you" })).toBeInTheDocument();
  });

  it("still shows a picture waiting as a proposal", () => {
    render(<ScenesCard scenes={scenes([run("a", { state: "PROPOSED", proposalUrl: "https://cdn/p.webp" })])} />);
    expect(screen.getAllByRole("img")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Use it" })).toBeInTheDocument();
  });
});
