/** The full-screen viewer costs nothing until opened, and still opens (GTM B12). */
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// Resolves the dynamic import at once, so the test sees what an opened viewer mounts.
vi.mock("next/dynamic", () => ({
  default: () => (props: { title: string; index: number }) => <div role="dialog" aria-label={`${props.title} ${props.index}`} />,
}));

const { LazyMediaViewer } = await import("@/components/shared/LazyMediaViewer");
const photo = (src: string) => ({
  id: src,
  kind: "IMAGE" as const,
  src,
  poster: null,
  renditions: [],
  durationMs: null,
  state: null,
  failureReason: null,
});
const props = {
  items: [photo("/a.jpg"), photo("/b.jpg")],
  title: "Rida",
  itemLabel: () => "",
  onIndexChange: () => {},
  onClose: () => {},
};

describe("LazyMediaViewer", () => {
  it("mounts nothing while closed", () => {
    const { container } = render(<LazyMediaViewer {...props} index={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("mounts nothing for an empty list, even when asked to open", () => {
    const { container } = render(<LazyMediaViewer {...props} items={[]} index={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("mounts the viewer when opened, at an index the list still holds", () => {
    render(<LazyMediaViewer {...props} index={5} />);
    expect(screen.getByRole("dialog", { name: "Rida 1" })).toBeInTheDocument();
  });
});
