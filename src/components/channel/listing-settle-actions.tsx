"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { LockedAction } from "@/components/subscriptions/locked-action";
import { useMutation } from "@/hooks/core/useMutation";
import type { ListingSource } from "@server/channels/channel-connection.types";

import { channelsApiClient } from "./channelsApiClient";
import { MatchPicker } from "./match-picker";
import { SETTLE_ACTION, SETTLE_TOAST } from "./settle-copy";
import { ROUTES } from "@server/shared/routes";
import { featureForSource } from "./source-feature";

interface ListingSettleActionsProps {
  orgId: string;
  channel: ListingSource;
  label: string;
  listingId: string;
}

/** The details panel's three choices for an unsettled listing (product-merge R1). Never disabled. */
export function ListingSettleActions({ orgId, channel, label, listingId }: ListingSettleActionsProps) {
  const router = useRouter();
  const addNewHref = `${ROUTES.org.channelSettle(orgId)}?listing=${listingId}`;

  const bringBack = useMutation(() => channelsApiClient.bringBackListing(orgId, channel, listingId), {
    showToast: false,
    onSuccess: () => {
      toast.success(SETTLE_TOAST.broughtBack);
      router.refresh();
    },
    onError: () => toast.error(SETTLE_TOAST.failed),
  });

  const leaveOff = useMutation(() => channelsApiClient.leaveOffListing(orgId, channel, listingId), {
    showToast: false,
    onSuccess: () => {
      toast(SETTLE_TOAST.leftOff, {
        duration: 5000,
        action: { label: SETTLE_ACTION.undo, onClick: () => void bringBack.mutate().catch(() => undefined) },
      });
      router.refresh();
    },
    onError: () => toast.error(SETTLE_TOAST.failed),
  });

  return (
    <div className="flex flex-col gap-2 md:flex-row md:flex-wrap md:justify-end">
      <LockedAction feature={featureForSource(channel)} label={SETTLE_ACTION.addNew} className="min-h-10">
        <Button asChild className="min-h-10">
          <Link href={addNewHref}>{SETTLE_ACTION.addNew}</Link>
        </Button>
      </LockedAction>
      <LockedAction feature={featureForSource(channel)} label={SETTLE_ACTION.match} variant="outline" className="min-h-10">
        <MatchPicker
          orgId={orgId}
          listingId={listingId}
          label={label}
          addNewHref={addNewHref}
          trigger={
            <Button variant="outline" className="min-h-10">
              {SETTLE_ACTION.match}
            </Button>
          }
        />
      </LockedAction>
      <LockedAction feature={featureForSource(channel)} label={SETTLE_ACTION.leaveOff} variant="ghost" className="min-h-10">
        <Button
          variant="ghost"
          className="min-h-10"
          onClick={() => void leaveOff.mutate().catch(() => undefined)}
          pending={leaveOff.isLoading}
        >
          {SETTLE_ACTION.leaveOff}
        </Button>
      </LockedAction>
    </div>
  );
}
