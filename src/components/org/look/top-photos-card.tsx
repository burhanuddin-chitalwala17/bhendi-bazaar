"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SECTION } from "@server/catalog/storefront-themes";
import { TOP_PHOTOS_COPY } from "./section-copy";
import { SectionSheet } from "./section-sheet";

/** The hero photos (phone and desktop framing) were reachable only by tapping the preview; this is the visible door. */
export function TopPhotosCard({ orgId, count, hasCover }: { orgId: string; count: number; hasCover: boolean }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{TOP_PHOTOS_COPY.title}</CardTitle>
        <CardDescription>{TOP_PHOTOS_COPY.help}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {count > 0 ? TOP_PHOTOS_COPY.count(count) : hasCover ? TOP_PHOTOS_COPY.coverStandsIn : TOP_PHOTOS_COPY.none}
        </p>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpen(true)}>
          {TOP_PHOTOS_COPY.edit}
        </Button>
      </CardContent>
      {open && (
        <SectionSheet
          orgId={orgId}
          section={SECTION.HERO}
          size="full"
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false);
            router.refresh();
          }}
        />
      )}
    </Card>
  );
}
