"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { shrinkPhoto } from "@/lib/image/shrink";
import { takePicks } from "./picks";

/** A photo picked and shrunk on this phone, not yet registered on a batch (B1). */
export interface PickedPhoto {
  clientKey: string;
  name: string;
  file: File;
  preview: string;
}

export interface PickNotice {
  /** "You picked {n}": set when more than the batch holds was chosen. */
  picked: number | null;
  notPhotos: string[];
}

let counter = 0;
const newKey = () => `p-${Date.now().toString(36)}-${(counter += 1)}-${Math.random().toString(36).slice(2, 6)}`;

/**
 * Picking photos (B1, D2): each is read and shrunk as it is chosen, the grid fills as each is read, the batch's room of 50 is
 * kept and the rest are said to be left out. Nothing is sent from here.
 */
export function usePickedPhotos(alreadyInBatch: number) {
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [reading, setReading] = useState(0);
  const [notice, setNotice] = useState<PickNotice | null>(null);
  const urls = useRef<string[]>([]);

  useEffect(() => {
    const held = urls.current;
    return () => held.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const add = useCallback(
    async (files: File[]) => {
      const outcome = takePicks(files, alreadyInBatch + photos.length);
      setNotice({ picked: outcome.picked, notPhotos: outcome.notPhotos });
      setReading((n) => n + outcome.kept.length);
      for (const file of outcome.kept) {
        const shrunk = await shrinkPhoto(file);
        setReading((n) => n - 1);
        if (!shrunk) {
          setNotice((current) => ({ picked: current?.picked ?? null, notPhotos: [...(current?.notPhotos ?? []), file.name] }));
          continue;
        }
        const preview = URL.createObjectURL(shrunk);
        urls.current.push(preview);
        setPhotos((current) => [...current, { clientKey: newKey(), name: file.name, file: shrunk, preview }]);
      }
    },
    [alreadyInBatch, photos.length],
  );

  const clear = useCallback(() => setPhotos([]), []);
  const dismissNotice = useCallback(() => setNotice(null), []);
  return { photos, reading, notice, add, clear, dismissNotice };
}
