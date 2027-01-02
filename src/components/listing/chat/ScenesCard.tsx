"use client";

import { useEffect, useRef, useState } from "react";

const KEPT_NOTE_MS = 4_000;
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { SCENES_COPY } from "./chat-copy";
import { SCENES, type AutoScenes } from "./useAutoScenes";

/** The two pictures we made, with one button to keep both (auto-listing ux.md step 4). Absent when there are none. */
export function ScenesCard({ scenes }: { scenes: AutoScenes }) {
  const card = useRef<HTMLElement>(null);
  // The pictures arrive while the shop reads the text above: bring them into view.
  useEffect(() => {
    if (scenes.state === SCENES.READY) card.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [scenes.state]);
  if (scenes.state === SCENES.MAKING) {
    return (
      <p role="status" className="flex items-center gap-2 rounded-card border border-border bg-card p-4 text-small text-muted-foreground">
        <Spinner />
        {SCENES_COPY.making}
      </p>
    );
  }
  if (scenes.state === SCENES.KEPT) return <KeptNote />;
  if (scenes.state !== SCENES.READY) return null;
  return (
    <section ref={card} aria-label={SCENES_COPY.title(scenes.runs.length)} className="space-y-3 rounded-card border border-border bg-card p-4">
      <h2 className="text-title font-semibold">{SCENES_COPY.title(scenes.runs.length)}</h2>
      <div className="grid grid-cols-2 gap-3">
        {scenes.runs.map((run, i) =>
          // An Improve with AI picture is kept as soon as it is made: it has a result, not a proposal.
          (run.resultRef ?? run.proposalUrl) ? (
            <Image key={run.id} src={(run.resultRef ?? run.proposalUrl) as string} alt={SCENES_COPY.alt(i + 1)} width={320} height={320} sizes="(min-width: 1024px) 240px, 45vw" className="aspect-square w-full rounded-field object-cover" />
          ) : null,
        )}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" className="min-h-10" onClick={() => void scenes.useBoth()}>{SCENES_COPY.keepLabel(scenes.runs.length)}</Button>
        <Button type="button" variant="outline" className="min-h-10" onClick={() => void scenes.skip()}>{SCENES_COPY.skip}</Button>
      </div>
    </section>
  );
}

/** Said once when the pictures land in the gallery, then gone: the preview shows them from there. */
function KeptNote() {
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setShown(false), KEPT_NOTE_MS);
    return () => clearTimeout(timer);
  }, []);
  return shown ? <p role="status" className="text-small text-muted-foreground">{SCENES_COPY.kept}</p> : null;
}
