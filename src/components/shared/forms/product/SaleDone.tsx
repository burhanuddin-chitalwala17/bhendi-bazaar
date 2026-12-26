"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { ListingStatusLine } from "@/components/channel/listing-status-line";
import { adminSellPlacesApiClient } from "@/components/channel/adminSellPlacesApiClient";
import { sellPlacesApiClient } from "@/components/channel/sellPlacesApiClient";
import { WHERE_SELLING_COPY as COPY } from "@/components/channel/where-selling-copy";
import { useProductsBasePath } from "@/components/product/console/useProductsBasePath";
import { formatCurrency } from "@/lib/format";
import { CHANNEL_LABELS } from "@server/shared/channels";
import { ROUTES } from "@server/shared/routes";
import { isMarketplaceChannel } from "@server/channels/channel-connection.types";
import { LISTING_STATUS } from "@server/channels/platform-listing.types";
import { SELL_STATE, type ListingRefusalDTO, type MarketplacePlaceDTO } from "@server/channels/sell-places.types";
import { ExpandableLine } from "@/components/channel/expandable-line";
import { whatToFix } from "@/components/channel/sell-places-view";
import { PUT_ON_SALE_COPY } from "./draft-copy";
import type { SoldProduct } from "./usePutOnSale";

/** How long the success screen waits before it asks for a marketplace's answer again. */
const AGAIN_MS = 15_000;

/**
 * "On sale now" (sale-preview P6, Q8): the shop's link with Share and Copy, "Where it's selling" with each marketplace the sale started in
 * today's status words, and what to do next. The sale here stands whatever a marketplace answers; a row on its own never changes it.
 */
export function SaleDone({ product, orgId, team, onStartAnother }: { product: SoldProduct; orgId: string; team: boolean; onStartAnother: () => void }) {
  const router = useRouter();
  const base = useProductsBasePath();
  const [copied, setCopied] = useState(false);
  const kept = (product.channels?.kept ?? []).filter(isMarketplaceChannel);
  const dropped = (product.channels?.dropped ?? []).filter((d) => isMarketplaceChannel(d.channel));
  const [places, setPlaces] = useState<MarketplacePlaceDTO[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  // What a marketplace turned it down for, read once its listing needs attention: "Amazon says: {reason}" (P6 Terminal error).
  const [refusals, setRefusals] = useState<Record<string, ListingRefusalDTO>>({});
  const attention = kept.filter((c) => places?.find((p) => p.channel === c)?.status?.status === LISTING_STATUS.ATTENTION && !refusals[c]);

  // The sale has the job queued; each row reads "Pending" until the listing says more, and is asked again while it waits.
  useEffect(() => {
    if (kept.length === 0 || !orgId) return;
    let live = true;
    const read = team ? adminSellPlacesApiClient.places(product.id) : sellPlacesApiClient.places(orgId, product.id);
    read
      .then((dto) => live && (setPlaces(dto.marketplaces), setFailed(false)))
      .catch(() => live && setFailed(true));
    const done = (places ?? []).length > 0 && kept.every((c) => {
      const st = places!.find((p) => p.channel === c)?.status?.status;
      return st === LISTING_STATUS.LIVE || st === LISTING_STATUS.ATTENTION || st === LISTING_STATUS.CHOOSE_PAGE;
    });
    const timer = done ? null : setTimeout(() => live && !document.hidden && setRound((n) => n + 1), AGAIN_MS);
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `kept` is the sale's own answer, fixed for this screen
  }, [round, product.id, orgId, team]);

  useEffect(() => {
    if (attention.length === 0 || !orgId) return;
    let live = true;
    for (const channel of attention) {
      const read = team ? adminSellPlacesApiClient.refusal(product.id, channel) : sellPlacesApiClient.refusal(orgId, product.id, channel);
      read.then((out) => live && out.refusal && setRefusals((now) => ({ ...now, [channel]: out.refusal! }))).catch(() => undefined);
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each marketplace that comes to need attention
  }, [attention.join(","), product.id, orgId, team]);

  const link = () => new URL(ROUTES.product(product.slug), window.location.origin).toString();
  const share = () => window.open(`https://wa.me/?text=${encodeURIComponent(`${product.name}\n${link()}`)}`, "_blank");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link());
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-6 rounded-card border border-border bg-card p-4 md:p-6">
      <div className="flex items-start gap-3">
        {/^(https?:\/\/|\/)/.test(product.thumbnail) ? (
          <Image src={product.thumbnail} alt="" width={64} height={64} sizes="64px" className="size-16 shrink-0 rounded-field bg-muted object-cover" />
        ) : (
          <span className="flex size-16 shrink-0 items-center justify-center rounded-full bg-success/10"><Icon name="success" size="xl" tone="success" /></span>
        )}
        <div className="min-w-0 space-y-1">
          <h2 className="text-xl font-semibold text-foreground">{COPY.onSaleNow}</h2>
          <p className="break-words text-sm text-foreground">{product.name}</p>
          <p className="text-sm text-muted-foreground">{formatCurrency(product.price)}</p>
          {product.stock === 0 && <p className="text-sm text-warning">{PUT_ON_SALE_COPY.zeroStock}</p>}
        </div>
      </div>

      <section aria-label={COPY.tell} className="space-y-2">
        <h3 className="text-sm font-semibold text-foreground">{COPY.tell}</h3>
        {typeof window !== "undefined" && <p className="break-all text-sm text-muted-foreground">{link()}</p>}
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button type="button" size="lg" onClick={share}>{COPY.shareWhatsapp}</Button>
          <Button type="button" variant="outline" size="lg" onClick={() => void copy()}>{copied ? COPY.copied : COPY.copyLink}</Button>
        </div>
      </section>

      <section aria-label={COPY.title} className="space-y-2">
        <h3 className="text-sm font-semibold text-foreground">{COPY.title}</h3>
        <ul className="space-y-2 text-sm">
          <li className="flex items-center justify-between gap-2"><span className="font-medium">{COPY.store}</span><span className="text-muted-foreground">{COPY.onSale}</span></li>
          {kept.map((channel) => {
            const label = CHANNEL_LABELS[channel];
            const place = places?.find((p) => p.channel === channel);
            const status = place?.status ?? null;
            return (
              <li key={channel} className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{label}</span>
                  {status && status.status !== LISTING_STATUS.DRAFT ? <ListingStatusLine status={status} label={label} /> : <span className="text-muted-foreground">{COPY.pending(label)}</span>}
                </div>
                {(!status || status.status === LISTING_STATUS.SENT || status.status === LISTING_STATUS.CHECKING || status.status === LISTING_STATUS.DRAFT) && <p className="text-xs text-muted-foreground">{COPY.showAnswer}</p>}
                {status?.status === LISTING_STATUS.CHOOSE_PAGE && !team && (
                  <Button asChild size="sm" className="min-h-10 self-start"><Link href={ROUTES.org.newProductListing(orgId, product.id, channel)}>{COPY.choose}</Link></Button>
                )}
                {status?.status === LISTING_STATUS.ATTENTION && refusals[channel] && (
                  <div className="space-y-1">
                    {refusals[channel].issues.map((issue) => (
                      <ExpandableLine key={issue.message} className="text-sm">{COPY.says(label, issue.message)}</ExpandableLine>
                    ))}
                    {!team && refusals[channel].issues.some((i) => i.fact !== null) && <p className="text-sm text-muted-foreground">{COPY.fixAndResend(whatToFix(refusals[channel].issues))}</p>}
                  </div>
                )}
                {status?.status === LISTING_STATUS.ATTENTION && !team && (
                  refusals[channel]?.issues.every((i) => i.fact === null) ? (
                    <Button asChild variant="outline" size="sm" className="min-h-10 self-start"><Link href={ROUTES.org.productListing(orgId, product.id, channel)}>{COPY.openListing(label)}</Link></Button>
                  ) : (
                    <Button asChild size="sm" className="min-h-10 self-start"><Link href={ROUTES.org.productChat(orgId, product.id)}>{COPY.fixInChat}</Link></Button>
                  )
                )}
              </li>
            );
          })}
          {dropped.map((d) => {
            const label = CHANNEL_LABELS[d.channel as keyof typeof CHANNEL_LABELS];
            const why = COPY.why[d.reason]?.(label) ?? COPY.fallbackWhy;
            return <li key={d.channel} className="text-muted-foreground">{d.reason === SELL_STATE.NO_CATEGORY ? COPY.noCategoryTold(label) : COPY.notSent(label, why)}</li>;
          })}
        </ul>
        {failed && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm text-destructive">
            <span>{COPY.couldntCheck(kept.map((c) => CHANNEL_LABELS[c]).join(", "))}</span>
            <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={() => setRound((n) => n + 1)}>{COPY.tryAgain}</Button>
          </div>
        )}
        {kept.length > 0 && <p className="text-xs text-muted-foreground">{COPY.stays(kept.map((c) => CHANNEL_LABELS[c]).join(" and "))}</p>}
      </section>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button type="button" size="lg" variant="outline" onClick={() => { onStartAnother(); router.push(`${base}/new`); }}>{COPY.addAnother}</Button>
        <Button type="button" size="lg" variant="outline" onClick={() => router.push(`${base}/new?copyFrom=${encodeURIComponent(product.id)}`)}>{COPY.copyThisOne}</Button>
        <Button type="button" size="lg" variant="ghost" onClick={() => router.push(base)}>{COPY.backToProducts}</Button>
      </div>
    </div>
  );
}
