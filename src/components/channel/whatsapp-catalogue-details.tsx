"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";

import type { CatalogueDetailRowDTO } from "@server/channels/whatsapp-catalogue/catalogue-view.types";
import { ROUTES } from "@server/shared/routes";
import { Button } from "@/components/ui/button";
import { HANDOFF_WIDE, HandoffSheet } from "@/components/shared/overlays/handoff-sheet";

import { CATALOGUE } from "./channel-copy";
import { ExpandableLine } from "./expandable-line";
import { useCatalogueDetails } from "./useCatalogueDetails";

const ROW = "h-auto min-h-10 w-full justify-start whitespace-normal";

/** One collapsible group (ux.md "Many items"), its rows and how many more there are. */
function Group({ title, open: startOpen, children }: { title: string; open: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <section className="space-y-1">
      <Button variant="ghost" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={`${ROW} p-0 font-semibold hover:bg-transparent`}>
        {title}
      </Button>
      {open && children}
    </section>
  );
}

const more = (count: number, shown: number) => count > shown && <p className="text-small text-muted-foreground">{CATALOGUE.more(count - shown)}</p>;

function Refused({ orgId, row }: { orgId: string; row: CatalogueDetailRowDTO }) {
  return (
    <li className="space-y-1 border-b border-border py-2 last:border-0">
      <p className="font-medium">{row.name}</p>
      {row.metaReason && <ExpandableLine className="text-small text-muted-foreground">{row.metaReason}</ExpandableLine>}
      <Button asChild variant="outline" size="sm" className="min-h-10">
        <Link href={ROUTES.org.editProduct(orgId, row.productId)}>{CATALOGUE.fixProduct}</Link>
      </Button>
    </li>
  );
}

/**
 * "What's in your WhatsApp catalogue" (ux.md, R1, R8–R10): a sheet on a phone, a side panel from `lg:`;
 * left out grouped by why, refused with Meta's reason and Fix product.
 */
export function WhatsAppCatalogueDetails({ orgId, open, onOpenChange, trigger }: { orgId: string; open: boolean; onOpenChange: (open: boolean) => void; trigger: ReactNode }) {
  const { details, failed } = useCatalogueDetails(orgId, open);
  return (
    <HandoffSheet open={open} onOpenChange={onOpenChange} trigger={trigger} title={CATALOGUE.detailsTitle} closeLabel={CATALOGUE.close} wide={HANDOFF_WIDE.SIDE}>
      {failed ? (
        <p className="text-warning">{CATALOGUE.loadFailed}</p>
      ) : !details ? (
        <p aria-live="polite" className="text-muted-foreground">{CATALOGUE.loading}</p>
      ) : (
        <div className="space-y-4">
          <p>
            <span className="font-semibold">{CATALOGUE.groups.inCatalogue}</span> · {details.inCatalogue}
          </p>
          {details.refused.count > 0 && (
            <Group title={`${CATALOGUE.groups.refused} · ${details.refused.count}`} open>
              <ul>{details.refused.products.map((row) => <Refused key={row.productId} orgId={orgId} row={row} />)}</ul>
              {more(details.refused.count, details.refused.products.length)}
            </Group>
          )}
          {details.leftOut.length > 0 && <p className="font-semibold">{CATALOGUE.groups.leftOut}</p>}
          {details.leftOut.map((group) => (
            <Group key={group.reason} title={CATALOGUE.reason[group.reason](group.count)} open={details.leftOut.length === 1}>
              <ul className="space-y-1">
                {group.products.map((row) => (
                  <li key={row.productId}>
                    <Button asChild variant="ghost" className={`${ROW} p-0 font-normal`}>
                      <Link href={ROUTES.org.editProduct(orgId, row.productId)}>{row.name}</Link>
                    </Button>
                  </li>
                ))}
              </ul>
              {more(group.count, group.products.length)}
            </Group>
          ))}
        </div>
      )}
    </HandoffSheet>
  );
}
