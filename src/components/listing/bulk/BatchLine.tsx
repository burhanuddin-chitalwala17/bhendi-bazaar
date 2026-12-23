import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { ROUTES } from "@server/shared/routes";
import type { BatchLineDTO } from "@server/listing/bulk/batch.types";
import { BULK_COPY } from "./bulk-copy";
import { LINE_SURFACE, batchLineText } from "./batch-line";

/** B9 on the Drafts tab: the open batch's line above the rows, full width at every size. */
export function BatchLine({ orgId, line }: { orgId: string; line: BatchLineDTO }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-card border border-border bg-card p-3">
      <Icon name="photos" size="md" tone="primary" />
      <p className="min-w-0 flex-1 text-small font-medium text-foreground">{batchLineText(line, LINE_SURFACE.DRAFTS)}</p>
      <Button asChild size="sm" variant="outline">
        <Link href={ROUTES.org.bulkPhotos(orgId)} prefetch={false}>{BULK_COPY.line.open}</Link>
      </Button>
    </div>
  );
}
