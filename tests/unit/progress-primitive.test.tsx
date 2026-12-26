import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Progress } from "@/components/ui/progress";

describe("Progress (ADR-0022 primitive)", () => {
  it("PR1 a known value reports now/min/max and a fill of that share", () => {
    render(<Progress label="Uploading" value={40} />);
    const bar = screen.getByRole("progressbar", { name: "Uploading" });
    expect(bar.getAttribute("aria-valuenow")).toBe("40");
    expect(bar.getAttribute("aria-valuemin")).toBe("0");
    expect(bar.getAttribute("aria-valuemax")).toBe("100");
    expect((bar.querySelector('[data-slot="progress-fill"]') as HTMLElement).style.width).toBe("40%");
  });

  it("PR2 a value past the ends is held inside them", () => {
    const { rerender } = render(<Progress label="x" value={250} />);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
    rerender(<Progress label="x" value={-5} />);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("0");
  });

  it("PR3 a custom max scales the fill (done of total)", () => {
    render(<Progress label="Working" value={1} max={4} />);
    const bar = screen.getByRole("progressbar");
    expect(bar.getAttribute("aria-valuemax")).toBe("4");
    expect((bar.querySelector('[data-slot="progress-fill"]') as HTMLElement).style.width).toBe("25%");
  });

  it("PR4 a zero max never divides by zero", () => {
    render(<Progress label="x" value={0} max={0} />);
    expect((screen.getByRole("progressbar").querySelector('[data-slot="progress-fill"]') as HTMLElement).style.width).toBe("0%");
  });

  it("PR5 no value is indeterminate: no valuenow, a pulse that stops for reduced motion", () => {
    render(<Progress label="Writing" />);
    const bar = screen.getByRole("progressbar", { name: "Writing" });
    expect(bar.hasAttribute("aria-valuenow")).toBe(false);
    const fill = bar.querySelector('[data-slot="progress-fill"]') as HTMLElement;
    expect(fill.className).toContain("animate-pulse");
    expect(fill.className).toContain("motion-reduce:animate-none");
  });
});
