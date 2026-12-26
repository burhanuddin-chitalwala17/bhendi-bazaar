"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Icon } from "@/components/ui/icon";
import { LockedSheet } from "@/components/subscriptions/locked-sheet";
import { useShopPlan } from "@/components/subscriptions/plan-context";
import { FEATURE } from "@/components/subscriptions/features";
import type { MarketplaceChannel } from "@server/channels/channel-connection.types";
import { FormDialog } from "@/components/shared/overlays/form-dialog";
import { ROUTES } from "@server/shared/routes";
import { PRODUCT_REFUSAL, SALE_STATUS } from "@server/listing/bulk/batch.types";
import { SALE_PHASE, type SelectionSale } from "./useSelectionSale";
import { BULK_COPY } from "./bulk-copy";

export interface SaleTicked {
  productId: string;
  version: number;
  ready: boolean;
}

interface Props {
  orgId: string;
  open: boolean;
  onClose: () => void;
  /** Every ticked product, ready or not: the ready ones are sent, the rest are counted as staying. */
  ticked: readonly SaleTicked[];
  sale: SelectionSale;
  /** "Prices: ₹899 each for the 3 Kurta colours, as you confirmed." — from a price just confirmed for a family. */
  pricesLine: string | null;
  /** Narrows the queue to what is left after a partial sale ("Finish the other {m}"). */
  onFinishOthers: () => void;
}

/** B7: the confirmation with its count per marketplace, the busy line, and the result (ux.md B7; sale-preview D5). */
export function SelectionSaleSheet({ orgId, open, onClose, ticked, sale, pricesLine, onFinishOthers }: Props) {
  const ready = ticked.filter((t) => t.ready);
  const stay = ticked.length - ready.length;
  const { phase, result, failure, places } = sale;
  const { shop } = useShopPlan();
  const [unticked, setUnticked] = useState<ReadonlySet<MarketplaceChannel>>(new Set());
  const [lockedOpen, setLockedOpen] = useState(false);
  // The counts are read again each time the sheet opens (B7 Stale); the ticks start on for every marketplace with products ready for it.
  const readIds = ticked.filter((t) => t.ready).map((t) => t.productId).join(",");
  const { readPlaces } = sale;
  useEffect(() => {
    if (!open) return;
    setUnticked(new Set());
    void readPlaces(readIds ? readIds.split(",") : []);
  }, [open, readIds, readPlaces]);
  const sendable = (places?.marketplaces ?? []).filter((m) => !m.locked && m.ready > 0);
  const chosen = sendable.map((m) => m.channel).filter((c) => !unticked.has(c));
  const finished = phase === SALE_PHASE.DONE && result !== null;
  const close = () => {
    if (phase === SALE_PHASE.BUSY) return;
    sale.reset();
    onClose();
  };
  const go = (items: ReadonlyArray<{ productId: string; version: number }>, channels: MarketplaceChannel[] = chosen) => void sale.run(items, channels);

  const title = (() => {
    if (finished) {
      if (result.failed > 0) return BULK_COPY.sale.failedSome(result.onSale, result.failed);
      return result.missing > 0 ? BULK_COPY.sale.partial(result.onSale, result.missing) : BULK_COPY.sale.onSale(result.onSale);
    }
    if (phase === SALE_PHASE.BUSY) return BULK_COPY.sale.busy(ready.length);
    return ready.length === 0 ? BULK_COPY.sale.tickSome : BULK_COPY.sale.title(ready.length);
  })();
  const failedItems = finished ? result.products.flatMap((p) => (p.status === SALE_STATUS.FAILED && p.reason === PRODUCT_REFUSAL.ERROR ? [{ productId: p.productId, version: ticked.find((t) => t.productId === p.productId)?.version ?? 1 }] : [])) : [];

  return (
    <>
    <FormDialog open={open} onOpenChange={(next) => { if (!next) close(); }} title={title}>
      <div className="space-y-3">
        {!finished && ready.length > 0 && (
          <>
            <p className="text-small text-muted-foreground">{BULK_COPY.sale.lead}</p>
            <p className="text-small font-medium text-foreground">{BULK_COPY.sale.count(ready.length)}</p>
            {(places?.marketplaces ?? []).some((m) => m.locked || m.ready > 0) && (
              <ul className="space-y-1" aria-label={BULK_COPY.sale.channelsLabel}>
                {places!.marketplaces.map((m) =>
                  m.locked ? (
                    <li key={m.channel}>
                      <Button type="button" variant="ghost" className="h-auto min-h-11 w-full justify-start whitespace-normal py-2 text-left" onClick={() => setLockedOpen(true)}>
                        <Icon name="lock" size="xs" />
                        {BULK_COPY.sale.channelLocked(m.label)}
                      </Button>
                    </li>
                  ) : m.ready > 0 ? (
                    <li key={m.channel}>
                      <Checkbox
                        label={BULK_COPY.sale.channelCount(m.label, m.ready)}
                        checked={!unticked.has(m.channel)}
                        onChange={() => setUnticked((now) => { const next = new Set(now); if (!next.delete(m.channel)) next.add(m.channel); return next; })}
                      />
                    </li>
                  ) : null,
                )}
              </ul>
            )}
            {stay > 0 && <p className="text-small text-muted-foreground">{BULK_COPY.sale.stay(stay)}</p>}
            {pricesLine && <p className="text-small text-muted-foreground">{pricesLine}</p>}
          </>
        )}
        {!finished && ready.length === 0 && ticked.length > 0 && <p className="text-small text-muted-foreground">{BULK_COPY.sale.noneReady}</p>}
        {finished && result.onSale > 0 && <p className="text-small text-muted-foreground">{BULK_COPY.sale.now}{sale.sent.length > 0 && ` ${BULK_COPY.sale.sending}`}</p>}
        {finished && result.products.some((p) => p.status === SALE_STATUS.FAILED && p.reason === PRODUCT_REFUSAL.CHANGED) && <p role="status" className="text-small text-muted-foreground">{BULK_COPY.sale.changedElsewhere}</p>}
        {failure && <p role="alert" className="text-small text-destructive">{failure}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {finished ? (
            <>
              {result.missing > 0 && <Button type="button" variant="outline" onClick={() => { sale.reset(); onFinishOthers(); onClose(); }}>{BULK_COPY.sale.finishOthers(result.missing)}</Button>}
              {failedItems.length > 0 && <Button type="button" variant="outline" pending={sale.phase === SALE_PHASE.BUSY} onClick={() => go(failedItems, sale.sent)}>{BULK_COPY.sale.retryThese(failedItems.length)}</Button>}
              {result.failed === 0 && result.missing === 0 && (
                <Button asChild><Link href={ROUTES.org.products(orgId)} prefetch={false}>{BULK_COPY.sale.backToProducts}</Link></Button>
              )}
              {(result.failed > 0 || result.missing > 0) && <Button type="button" onClick={close}>{BULK_COPY.price.close}</Button>}
            </>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={close}>{BULK_COPY.sale.notYet}</Button>
              {ready.length > 0 && (
                <Button type="button" pending={phase === SALE_PHASE.BUSY} onClick={() => go(ready)}>
                  {failure ? BULK_COPY.sale.tryAgain : BULK_COPY.sale.go(ready.length)}
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </FormDialog>
    <LockedSheet feature={FEATURE.CHANNELS} shop={shop} open={lockedOpen} onOpenChange={setLockedOpen} />
    </>
  );
}
