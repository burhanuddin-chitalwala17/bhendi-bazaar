// On a phone a tap is not a swipe: tapping play plays the video, and only a moved finger turns the slide.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Product } from "@/domain/product";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));
vi.mock("@/components/shared/LazyMediaViewer", () => ({
  LazyMediaViewer: ({ index, items }: { index: number | null; items: { kind: string; src: string }[] }) =>
    index === null ? null : <div role="dialog">{`${items[index].kind} ${items[index].src} of ${items.map((item) => item.kind).join(",")}`}</div>,
}));

const { ProductGallery } = await import("@/components/product/product-gallery");
const { PRODUCT_PAGE_COPY } = await import("@/components/product/product-copy");

const product = {
  name: "Agate",
  thumbnail: "/photo.jpg",
  media: [
    { id: "p", kind: "IMAGE", ref: "/photo.jpg", description: null, isThumbnail: true, slot: null, poster: null, durationMs: null, renditions: [], state: null },
    {
      id: "v", kind: "VIDEO", ref: "/v.mp4", description: null, isThumbnail: false, slot: null, poster: "/poster.jpg", durationMs: 11773,
      renditions: [{ key: "720p", url: "/v-720p.mp4", width: 404, height: 720 }], state: "ready",
    },
  ],
} as unknown as Product;

beforeAll(() => {
  window.matchMedia = vi.fn(() => ({ matches: false }) as unknown as MediaQueryList);
});

const counter = () => screen.getByText(/\d \/ 2/).textContent?.replace(/\s/g, "");

function tap(element: HTMLElement, x = 200) {
  fireEvent.touchStart(element, { touches: [{ clientX: x }], targetTouches: [{ clientX: x }] });
  fireEvent.touchEnd(element);
  fireEvent.click(element);
}

describe("the product gallery on touch", () => {
  it("plays the video on a tap of play, staying on the video slide", () => {
    const { container } = render(<ProductGallery {...product} />);
    fireEvent.click(screen.getByRole("button", { name: "Video 2" }));
    tap(screen.getByRole("button", { name: /play video/i }));
    expect(counter()).toBe("2/2");
    expect(container.querySelector("video")).not.toBeNull();
  });

  it("does not turn the slide on a tap of a photograph", () => {
    render(<ProductGallery {...product} />);
    tap(screen.getByAltText("Agate - Image 1"));
    expect(counter()).toBe("1/2");
  });

  it("still turns the slide on a swipe", () => {
    render(<ProductGallery {...product} />);
    const photo = screen.getByAltText("Agate - Image 1");
    fireEvent.touchStart(photo, { touches: [{ clientX: 300 }], targetTouches: [{ clientX: 300 }] });
    fireEvent.touchMove(photo, { touches: [{ clientX: 100 }], targetTouches: [{ clientX: 100 }] });
    fireEvent.touchEnd(photo);
    expect(counter()).toBe("2/2");
  });

  it("keeps the arrows off a phone, where swiping turns the slide", () => {
    render(<ProductGallery {...product} />);
    for (const name of [PRODUCT_PAGE_COPY.gallery.previous, PRODUCT_PAGE_COPY.gallery.next]) {
      expect(screen.getByRole("button", { name })).toHaveClass("hidden", "md:inline-flex");
    }
  });

  it("opens the whole gallery full screen, video included, at the photograph tapped", () => {
    render(<ProductGallery {...product} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    tap(screen.getByAltText("Agate - Image 1"));
    expect(screen.getByRole("dialog").textContent).toBe("IMAGE /photo.jpg of IMAGE,VIDEO");
  });
});
