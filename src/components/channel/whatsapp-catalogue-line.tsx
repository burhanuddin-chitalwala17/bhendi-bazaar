"use client";

import { useState } from "react";
import Link from "next/link";

import { CATALOGUE_LINE, type WhatsAppCatalogueDTO } from "@server/channels/whatsapp-catalogue/catalogue-view.types";
import { SOCIAL_PLATFORM } from "@server/channels/social/types";
import { ROUTES } from "@server/shared/routes";
import { Button } from "@/components/ui/button";
import { LockedAction } from "@/components/subscriptions/locked-action";
import { FEATURE } from "@/components/subscriptions/features";

import { CATALOGUE } from "./channel-copy";
import { useCatalogueLine } from "./useCatalogueLine";
import { SYNC_STATUS, useCatalogueSyncNow } from "./useCatalogueSyncNow";
import { WhatsAppCatalogueDetails } from "./whatsapp-catalogue-details";

const FULL = "min-h-10 w-full md:w-auto";
const SYNCABLE = new Set<string>([CATALOGUE_LINE.SUCCESS, CATALOGUE_LINE.STALE, CATALOGUE_LINE.RETRYABLE]);

/** The first send's "40 of 142" as a bar (ux.md "First use"). */
function Progress({ done, total, label }: { done: number; total: number; label: string }) {
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={label} className="h-1 overflow-hidden rounded-full bg-muted">
      <div className="h-full rounded-full bg-primary transition-all duration-base ease-standard" style={{ width: `${total > 0 ? (done / total) * 100 : 0}%` }} />
    </div>
  );
}

/**
 * The catalogue line on the WhatsApp card (whatsapp-catalogue ux.md state matrix, D7): the count and when
 * it updated, left out with Fix, refused opening the details, and Sync now.
 */
export function WhatsAppCatalogueLine({ orgId, catalogue }: { orgId: string; catalogue: WhatsAppCatalogueDTO }) {
  const { line, setLine } = useCatalogueLine(orgId, catalogue);
  const { status, sync } = useCatalogueSyncNow(orgId, setLine);
  const [open, setOpen] = useState(false);
  const busy = status === SYNC_STATUS.SYNCING || status === SYNC_STATUS.SLOW;

  if (line.line === CATALOGUE_LINE.STOPPED) return <p className="font-medium text-warning">{CATALOGUE.stopped}</p>;
  if (line.line === CATALOGUE_LINE.FIRST_USE) {
    const text = CATALOGUE.firstUse(line.inCatalogue, line.total);
    return (
      <div className="space-y-2">
        <p aria-live="polite">{text}</p>
        <Progress done={line.inCatalogue} total={line.total} label={text} />
      </div>
    );
  }
  if (line.line === CATALOGUE_LINE.EMPTY) {
    return (
      <div className="space-y-2">
        <p>{CATALOGUE.empty}</p>
        <Button asChild variant="outline" className={FULL}>
          <Link href={ROUTES.org.newProduct(orgId)}>{CATALOGUE.addProduct}</Link>
        </Button>
      </div>
    );
  }

  const stale = line.line === CATALOGUE_LINE.STALE;
  return (
    <div className="space-y-2">
      <p className={stale ? "font-medium text-warning" : undefined}>
        {CATALOGUE.inCatalogue(line.inCatalogue, line.updatedAt)}
        {stale && ` · ${CATALOGUE.waiting(line.waiting)}`}
      </p>
      {line.line === CATALOGUE_LINE.RETRYABLE && <p className="font-medium text-warning">{CATALOGUE.retryable}</p>}
      {line.leftOut > 0 && (
        <p>
          {CATALOGUE.leftOut(line.leftOut)} ·{" "}
          <Button asChild variant="link" className="h-auto min-h-10 p-0">
            <Link href={ROUTES.org.channelPublish(orgId, SOCIAL_PLATFORM.WHATSAPP)}>{CATALOGUE.fix}</Link>
          </Button>
        </p>
      )}
      {line.refused > 0 && (
        <Button variant="link" className="h-auto min-h-10 justify-start whitespace-normal p-0 text-destructive" onClick={() => setOpen(true)}>
          {CATALOGUE.refused(line.refused)}
        </Button>
      )}
      <p aria-live="polite" className="text-small text-muted-foreground">
        {status === SYNC_STATUS.SLOW ? CATALOGUE.stillSyncing : status === SYNC_STATUS.DONE ? CATALOGUE.synced : status === SYNC_STATUS.FAILED ? CATALOGUE.syncFailed : null}
      </p>
      <div className="flex flex-col gap-2 md:flex-row">
        {SYNCABLE.has(line.line) && (
          <LockedAction feature={FEATURE.SOCIAL_SELLING} label={CATALOGUE.syncNow} variant="outline" className={FULL}>
            <Button variant="outline" className={FULL} pending={busy} onClick={() => void sync()}>
              {busy ? CATALOGUE.syncing : CATALOGUE.syncNow}
            </Button>
          </LockedAction>
        )}
        <WhatsAppCatalogueDetails
          orgId={orgId}
          open={open}
          onOpenChange={setOpen}
          trigger={<Button variant="ghost" className={FULL}>{CATALOGUE.details}</Button>}
        />
      </div>
    </div>
  );
}
