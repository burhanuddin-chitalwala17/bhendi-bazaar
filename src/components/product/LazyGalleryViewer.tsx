"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type { GalleryViewer as Viewer } from "@/components/product/gallery-viewer";

const GalleryViewer = dynamic(() => import("@/components/product/gallery-viewer").then((m) => m.GalleryViewer), {
  ssr: false,
});

type Props = Omit<ComponentProps<typeof Viewer>, "index"> & {
  /** Null while the viewer is closed, when the editor pays nothing for it. */
  index: number | null;
};

/** The editor's full view, fetched and mounted only once something is opened in it. */
export function LazyGalleryViewer({ index, ...rest }: Props) {
  return index === null || rest.items.length === 0 ? null : <GalleryViewer index={Math.min(index, rest.items.length - 1)} {...rest} />;
}
