"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/shared/forms/FormField";
import { LockedAction } from "@/components/subscriptions/locked-action";
import { FEATURE } from "@/components/subscriptions/features";
import { SELL_STATE } from "@server/channels/sell-places.types";
import { sellPlacesApiClient } from "./sellPlacesApiClient";
import { adminSellPlacesApiClient } from "./adminSellPlacesApiClient";
import { WHERE_SELLING_COPY as COPY } from "./where-selling-copy";
import { CantTickSheet } from "./CantTickSheet";
import type { MarketplaceChannel } from "@server/channels/channel-connection.types";
import type { MarketplacePlaceDTO } from "@server/channels/sell-places.types";
import { ROUTES } from "@server/shared/routes";

/**
 * "Add it" on a marketplace the product is not on yet (sale-preview D4, P7): a ready marketplace is started at once and the page reads
 * again to Pending; one that needs facts opens its listing, which says what (the sale is never touched). Locked: today's plan sheet.
 */
export function AddMarketplace({ orgId, productId, productName, place, locked = false, team = false }: { orgId: string; productId: string; productName: string; place: MarketplacePlaceDTO; locked?: boolean; team?: boolean }) {
  const { channel, label } = place;
  const needs = place.state === SELL_STATE.NEEDS;
  const [sheet, setSheet] = useState(false);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [added, setAdded] = useState(false);
  // The team says why, as on every team action; the shop's own add has no box (sale-preview Q-reason).
  const [reason, setReason] = useState("");
  const [needReason, setNeedReason] = useState(false);
  const add = async () => {
    if (busy || added) return;
    if (team && reason.trim().length < 3) return setNeedReason(true);
    setNeedReason(false);
    setBusy(true);
    setFailed(false);
    try {
      if (team) await adminSellPlacesApiClient.add(productId, [channel], reason.trim());
      else await sellPlacesApiClient.add(orgId, productId, [channel]);
      setAdded(true);
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  // A marketplace that still needs facts opens the same sheet as "Where it will sell": answer in chat, or open its listing (P4).
  if (needs) {
    return (
      <>
        <Button type="button" size="sm" variant="outline" className="min-h-10 self-start" onClick={() => setSheet(true)}>{COPY.addIt}</Button>
        <CantTickSheet place={sheet ? place : null} feed={null} onClose={() => setSheet(false)} orgId={orgId} productId={productId} productName={productName} onSale team={team} chatHref={team ? ROUTES.admin.productChat(productId) : ROUTES.org.productChat(orgId, productId)} />
      </>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      {team && !added && (
        <FormField id={`add-reason-${channel}`} label={COPY.reasonLabel} hint={COPY.reasonHint}>
          <Textarea id={`add-reason-${channel}`} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
        </FormField>
      )}
      <LockedAction feature={FEATURE.CHANNELS} label={COPY.addIt} size="sm" variant="outline" className="min-h-10 self-start">
        <Button type="button" size="sm" variant="outline" className="min-h-10 self-start" pending={busy} disabled={locked || added} onClick={() => void add()}>{busy || added ? COPY.adding : COPY.addIt}</Button>
      </LockedAction>
      {needReason && <p role="alert" className="text-xs text-warning">{COPY.reasonNeeded}</p>}
      {failed && <p role="alert" className="text-xs text-destructive">{COPY.addFailed(label)}</p>}
    </div>
  );
}
