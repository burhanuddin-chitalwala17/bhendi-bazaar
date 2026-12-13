/** The YouTube link field is folded away until asked for, and empties only when the link went in. */
import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { YouTubeLinkField } from "@/components/product/youtube-link-field";
import { MEDIA_COPY } from "@/components/product/media-copy";

const copy = MEDIA_COPY.manager;

function Harness({ onAdd }: { onAdd: (link: string) => boolean }) {
  const [open, setOpen] = useState(false);
  return <YouTubeLinkField open={open} onOpenChange={setOpen} onAdd={onAdd} inputRef={null} />;
}

const toggle = () => screen.getByRole("button", { name: copy.youtubeToggle });

describe("YouTubeLinkField", () => {
  it("starts closed, with the toggle saying what it is for", () => {
    render(<Harness onAdd={() => true} />);
    expect(toggle()).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(copy.youtubeToggleHint)).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: copy.youtubeLabel })).toBeNull();
  });

  it("opens on the chevron and closes on it again", () => {
    render(<Harness onAdd={() => true} />);
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("textbox", { name: copy.youtubeLabel })).toBeInTheDocument();
    fireEvent.click(toggle());
    expect(screen.queryByRole("textbox", { name: copy.youtubeLabel })).toBeNull();
  });

  it("hands over the pasted link and empties once it went in", () => {
    const onAdd = vi.fn(() => true);
    render(<Harness onAdd={onAdd} />);
    fireEvent.click(toggle());
    const input = screen.getByRole("textbox", { name: copy.youtubeLabel });
    fireEvent.change(input, { target: { value: "https://youtu.be/abc" } });
    fireEvent.click(screen.getByRole("button", { name: copy.addVideo }));
    expect(onAdd).toHaveBeenCalledWith("https://youtu.be/abc");
    expect(input).toHaveValue("");
  });

  it("keeps a refused link, so it can be corrected", () => {
    render(<Harness onAdd={() => false} />);
    fireEvent.click(toggle());
    const input = screen.getByRole("textbox", { name: copy.youtubeLabel });
    fireEvent.change(input, { target: { value: "not a link" } });
    fireEvent.click(screen.getByRole("button", { name: copy.addVideo }));
    expect(input).toHaveValue("not a link");
  });
});
