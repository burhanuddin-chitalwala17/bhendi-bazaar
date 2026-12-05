"use client";

import { useState } from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { HANDOFF_WIDE, HandoffSheet } from "@/components/shared/overlays/handoff-sheet";
import { FIRST_OFFER_BLOCK, type FirstOfferBlock, type FirstOfferDTO } from "@server/audience/first-offer.types";
import { ROUTES } from "@server/shared/routes";
import { FIRST_OFFER_UI_COPY } from "./audience-copy";
import { useStartFirstOffer } from "./useStartFirstOffer";

const fixHref = (orgId: string, block: FirstOfferBlock) =>
  block === FIRST_OFFER_BLOCK.NOT_CONNECTED
    ? ROUTES.org.channels(orgId)
    : block === FIRST_OFFER_BLOCK.LIMIT_NOT_SET
      ? ROUTES.org.messaging(orgId, { limit: true })
      : block === FIRST_OFFER_BLOCK.NO_TEMPLATE
        ? ROUTES.org.messageTemplates(orgId)
        : ROUTES.org.products(orgId);

/** The message as WhatsApp shows it, with the picked product (ux.md journey 7). */
function Preview({ preview, product }: { preview: NonNullable<FirstOfferDTO["preview"]>; product: string }) {
  return (
    <figure className="space-y-2 rounded-card border border-border bg-muted p-3">
      <figcaption className="text-small text-muted-foreground">{FIRST_OFFER_UI_COPY.previewLabel}</figcaption>
      <p className="whitespace-pre-line text-body">{preview.body.replace(/\{\{\s*PRODUCT\s*\}\}/g, product)}</p>
      {preview.footer && <p className="text-small text-muted-foreground">{preview.footer}</p>}
      <ul className="flex flex-col gap-1">
        {preview.buttons.map((b) => (
          <li key={b} className="rounded-card border border-border bg-background px-3 py-2 text-center text-small text-primary">
            {b}
          </li>
        ))}
      </ul>
    </figure>
  );
}

/** Grow card → Send first offer (ux.md journey 7, A6): product, preview, cost and pace, then Send. */
export function FirstOfferSheet({ orgId, offer, label }: { orgId: string; offer: FirstOfferDTO; label: string }) {
  const [open, setOpen] = useState(false);
  const [productId, setProductId] = useState(offer.products[0]?.id ?? "");
  const start = useStartFirstOffer(orgId, () => setOpen(false));
  const product = offer.products.find((p) => p.id === productId) ?? offer.products[0];

  return (
    <HandoffSheet
      open={open}
      onOpenChange={setOpen}
      wide={HANDOFF_WIDE.SIDE}
      title={FIRST_OFFER_UI_COPY.title}
      closeLabel={FIRST_OFFER_UI_COPY.close}
      trigger={<Button size="lg">{label}</Button>}
    >
      {offer.blocked ? (
        <div className="space-y-3">
          <p className="text-body">{FIRST_OFFER_UI_COPY.blocked[offer.blocked]}</p>
          <Button asChild variant="outline">
            <Link href={fixHref(orgId, offer.blocked)}>{FIRST_OFFER_UI_COPY.fix[offer.blocked]}</Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="first-offer-product">{FIRST_OFFER_UI_COPY.product}</Label>
            <Select id="first-offer-product" value={product?.id ?? ""} onChange={(e) => setProductId(e.target.value)}>
              {offer.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
          {offer.preview && product && <Preview preview={offer.preview} product={product.name} />}
          <p className="text-small text-muted-foreground">{FIRST_OFFER_UI_COPY.once}</p>
          <div className="space-y-1">
            <p className="text-body tabular-nums">{FIRST_OFFER_UI_COPY.cost(offer.eligible, offer.pricePaise, offer.estimatePaise)}</p>
            {offer.limitPaise !== null && <p className="text-small text-muted-foreground tabular-nums">{FIRST_OFFER_UI_COPY.month(offer.usedPaise, offer.limitPaise)}</p>}
            {offer.doneBy && <p className="text-small text-muted-foreground">{FIRST_OFFER_UI_COPY.pace(offer.doneBy)}</p>}
          </div>
          {start.error && (
            <p role="alert" className="text-small text-destructive">
              {start.error}
            </p>
          )}
          <Button
            size="lg"
            className="w-full md:w-auto"
            pending={start.isLoading}
            disabled={!product || offer.eligible === 0}
            onClick={() => product && void start.mutate({ productId: product.id, count: offer.eligible }).catch(() => undefined)}
          >
            {start.isLoading ? FIRST_OFFER_UI_COPY.starting : FIRST_OFFER_UI_COPY.sendTo(offer.eligible, offer.estimatePaise)}
          </Button>
        </div>
      )}
    </HandoffSheet>
  );
}
