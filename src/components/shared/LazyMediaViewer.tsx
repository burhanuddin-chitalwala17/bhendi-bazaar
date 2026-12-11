"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import type { MediaViewer as Viewer } from "@/components/shared/media-viewer";

const MediaViewer = dynamic(() => import("@/components/shared/media-viewer").then((m) => m.MediaViewer), {
  ssr: false,
});

type Props = Omit<ComponentProps<typeof Viewer>, "index"> & {
  /** Null while the viewer is closed, which is when a page pays nothing for it. */
  index: number | null;
};

/** The viewer, fetched and mounted only once something is opened in it. */
export function LazyMediaViewer({ index, ...rest }: Props) {
  return index === null || rest.items.length === 0 ? null : (
    <MediaViewer index={Math.min(index, rest.items.length - 1)} {...rest} />
  );
}
