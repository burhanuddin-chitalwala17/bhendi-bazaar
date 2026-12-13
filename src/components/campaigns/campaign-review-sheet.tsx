"use client";

import type { ReactNode } from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { HANDOFF_WIDE, HandoffSheet } from "@/components/shared/overlays/handoff-sheet";
import { formatDate } from "@/lib/format";
import type { CampaignDTO } from "@server/campaigns/campaign.types";
import { ROUTES } from "@server/shared/routes";
import { CAMPAIGNS_UI_COPY } from "./campaigns-copy";
import { useCampaignReviewCount, useConfirmCampaign } from "./useCampaignReview";

interface CampaignReviewSheetProps {
  orgId: string;
  open: boolean;
  onClose: () => void;
  /** The saved draft the sheet counts; null until the first save. */
  campaign: CampaignDTO | null;
  trigger: ReactNode;
}

const whenLabel = (iso: string) => formatDate(iso, { weekday: "short", hour: "numeric", minute: "2-digit" });

/** Before you send (R2, Q3, ux.md journeys 1 and 4): who gets it, who is skipped and why, and the money on the button. */
export function CampaignReviewSheet({ orgId, open, onClose, campaign, trigger }: CampaignReviewSheetProps) {
  const count = useCampaignReviewCount(orgId, campaign, open);
  const confirm = useConfirmCampaign(orgId);
  const review = count.data?.review;
  const scheduled = campaign?.scheduledAt ?? null;
  const fix = (label: string) => (
    <Button asChild variant="outline">
      <Link href={ROUTES.org.channels(orgId)}>{label}</Link>
    </Button>
  );

  let body: ReactNode;
  if (count.error) {
    body = (
      <div className="space-y-3">
        <p role="alert" className="text-small text-destructive">
          {CAMPAIGNS_UI_COPY.reviewFailed}
        </p>
        <Button variant="outline" onClick={() => void count.refetch()}>
          {CAMPAIGNS_UI_COPY.tryAgain}
        </Button>
      </div>
    );
  } else if (!review || count.loading || !campaign) {
    body = (
      <p aria-live="polite" className="flex items-center gap-2 text-body">
        <Spinner />
        {CAMPAIGNS_UI_COPY.counting}
      </p>
    );
  } else if (!review.connected) {
    body = (
      <div className="space-y-3">
        <p className="text-body">{CAMPAIGNS_UI_COPY.notConnected}</p>
        {fix(CAMPAIGNS_UI_COPY.connect)}
      </div>
    );
  } else if (!review.month.limitSet) {
    body = (
      <div className="space-y-3">
        <p className="text-body">{CAMPAIGNS_UI_COPY.limitNotSet}</p>
        {fix(CAMPAIGNS_UI_COPY.setLimit)}
      </div>
    );
  } else {
    const { notOptedIn, stopped, howOften } = review.skipped;
    const skipped = notOptedIn + stopped + howOften;
    body = (
      <div aria-live="polite" className="space-y-3">
        <p className="text-title font-semibold tabular-nums">{CAMPAIGNS_UI_COPY.willGet(review.willGet)}</p>
        {skipped > 0 && <p className="text-small text-muted-foreground">{CAMPAIGNS_UI_COPY.skipped(skipped, notOptedIn, stopped, howOften)}</p>}
        <p className="text-body">{CAMPAIGNS_UI_COPY.cost(review.pricePaise, review.estimatePaise)}</p>
        {review.month.limitPaise !== null && (
          <p className="text-small text-muted-foreground">{CAMPAIGNS_UI_COPY.month(review.month.spentPaise + review.month.reservedPaise, review.month.limitPaise)}</p>
        )}
        {review.overLimitPaise > 0 && <p className="text-small text-warning">{CAMPAIGNS_UI_COPY.overLimit(review.overLimitPaise, review.wouldHold)}</p>}
        {confirm.error && (
          <p role="alert" className="text-small text-destructive">
            {CAMPAIGNS_UI_COPY.startFailed}
          </p>
        )}
        <div className="flex flex-col gap-2 md:flex-row-reverse">
          {review.willGet > 0 && (
            <Button
              size="lg"
              pending={confirm.isLoading}
              onClick={() => void confirm.mutate({ campaign, count: review.willGet, scheduled: scheduled !== null }).catch(() => undefined)}
            >
              {confirm.isLoading ? CAMPAIGNS_UI_COPY.starting : scheduled ? CAMPAIGNS_UI_COPY.scheduleFor(whenLabel(scheduled)) : CAMPAIGNS_UI_COPY.sendTo(review.willGet, review.estimatePaise)}
            </Button>
          )}
          {review.overLimitPaise > 0 && fix(CAMPAIGNS_UI_COPY.raiseLimit)}
        </div>
      </div>
    );
  }

  return (
    <HandoffSheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      wide={HANDOFF_WIDE.SIDE}
      title={CAMPAIGNS_UI_COPY.sections.review}
      closeLabel={CAMPAIGNS_UI_COPY.close}
      trigger={trigger}
    >
      {body}
    </HandoffSheet>
  );
}
