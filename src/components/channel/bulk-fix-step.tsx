import Link from "next/link";

import { Button } from "@/components/ui/button";
import { BULK_FIX, type BulkOverviewDTO } from "@server/channels/bulk-publish.types";

import { BULK, fixGroupName } from "./bulk-publish-copy";
import { fixAction } from "./bulk-steps";

/** Step 1 (R2, R7): what needs a fix, grouped by the fix, each opening the page that fixes it for all of them. */
export function BulkFixStep({ orgId, overview }: { orgId: string; overview: BulkOverviewDTO }) {
  if (overview.groups.length === 0) return <p className="text-small text-muted-foreground">{BULK.noFixes}</p>;
  return (
    <ul className="flex flex-col gap-3 md:gap-0 md:divide-y md:divide-border md:rounded-card md:border md:bg-card">
      {overview.groups.map((group) => {
        const action = fixAction(orgId, overview.source, group);
        const name = fixGroupName(group.fix, group.label);
        return (
          <li key={group.key} className="flex flex-col gap-2 rounded-card border bg-card p-4 md:flex-row md:items-center md:justify-between md:rounded-none md:border-0 md:bg-transparent">
            <div className="flex min-w-0 flex-col gap-1">
              <p className="text-small font-semibold">{`${name} · ${group.productIds.length}`}</p>
              {action.kind === "ours" && <p className="text-caption text-muted-foreground">{BULK.ours}</p>}
              {group.fix === BULK_FIX.REFUSED && <p className="text-caption text-muted-foreground">{BULK.refusedWhy}</p>}
            </div>
            {action.kind === "link" && (
              <Button asChild variant="outline" className="min-h-10 w-full md:w-auto">
                <Link href={action.href}>{BULK.fixButton(group.productIds.length)}</Link>
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
