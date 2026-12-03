"use client";

import { Button } from "@/components/ui/button";
import { MESSAGING_COPY } from "./messaging-copy";
import { useArchiveTemplate } from "./useArchiveTemplate";

/** Archive one template (Q7): the list re-reads once it is gone. */
export function ArchiveTemplateButton({ orgId, id }: { orgId: string; id: string }) {
  const archive = useArchiveTemplate(orgId);
  return (
    <Button variant="ghost" size="sm" className="min-h-11" pending={archive.isLoading} onClick={() => void archive.mutate(id).catch(() => undefined)}>
      {archive.isLoading ? MESSAGING_COPY.templates.archiving : MESSAGING_COPY.templates.archive}
    </Button>
  );
}
