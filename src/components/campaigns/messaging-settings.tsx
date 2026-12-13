"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";
import { NUMBER_RATING, SPEND_STATE, type MessagingPageDTO } from "@server/campaigns/campaigns.types";
import { ROUTES } from "@server/shared/routes";
import { AdvancedFold } from "./advanced-fold";
import { HoursCard } from "./hours-card";
import { LimitSheet } from "./limit-sheet";
import { MESSAGING_COPY } from "./messaging-copy";
import { SPEND_TONE, spendView } from "./messaging-view";
import { useMessagingPage } from "./useMessagingPage";

const BAR = { [SPEND_TONE.OK]: "bg-primary", [SPEND_TONE.WARNING]: "bg-warning", [SPEND_TONE.DANGER]: "bg-destructive" };

/** Messaging settings (whatsapp-sending ux.md): spend card first, hours, quality, Advanced folded, then templates. One column. */
export function MessagingSettings({ orgId, initial, openLimit }: { orgId: string; initial: MessagingPageDTO; openLimit: boolean }) {
  const { page, setPage, reload } = useMessagingPage(initial);
  const view = spendView(page);
  const rating = page.rating ? MESSAGING_COPY.quality.label[page.rating] : null;

  return (
    <div className="space-y-4">
      {page.connected ? (
        <section className={cn("space-y-3 rounded-card border bg-card p-4", page.spendState === SPEND_STATE.FIRST_USE ? "border-warning bg-warning/10" : "border-border")}
          aria-labelledby="spend"
        >
          <h2 id="spend" className="text-body font-semibold">{MESSAGING_COPY.spend.title}</h2>
          <p className={cn("text-body", view.tone === SPEND_TONE.DANGER && "font-medium text-destructive")}>{view.line}</p>
          {view.percent !== null && (
            <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={view.percent} aria-label={MESSAGING_COPY.spend.title}>
              <div className={cn("h-full", BAR[view.tone])} style={{ width: `${view.percent}%` }} />
            </div>
          )}
          {view.sub && <p className="text-small text-muted-foreground">{view.sub}</p>}
          <LimitSheet
            orgId={orgId}
            page={page}
            defaultOpen={openLimit}
            onSaved={setPage}
            onStale={reload}
            trigger={<Button variant={view.tone === SPEND_TONE.OK ? "outline" : "default"} className="min-h-11 w-full sm:w-auto">{view.action}</Button>}
          />
        </section>
      ) : (
        <section className="space-y-3 rounded-card border border-border bg-card p-4">
          <p className="text-body">{MESSAGING_COPY.notConnected}</p>
          <Button asChild className="min-h-11 w-full sm:w-auto">
            <Link href={ROUTES.org.channels(orgId)}>{MESSAGING_COPY.connect}</Link>
          </Button>
        </section>
      )}

      <HoursCard orgId={orgId} page={page} onSaved={setPage} onStale={reload} />

      {page.connected && rating && (
        <section className="space-y-1 rounded-card border border-border bg-card p-4">
          {page.rating === NUMBER_RATING.HIGH ? (
            <p className="text-body">{MESSAGING_COPY.quality.line(rating)}</p>
          ) : (
            <details>
              <summary className={cn("min-h-11 cursor-pointer text-body", page.rating === NUMBER_RATING.LOW && "text-warning")}>
                {MESSAGING_COPY.quality.low(rating)} <span className="underline">{MESSAGING_COPY.quality.why}</span>
              </summary>
              <p className="text-small text-muted-foreground">{MESSAGING_COPY.quality.whyBody}</p>
            </details>
          )}
        </section>
      )}

      <AdvancedFold orgId={orgId} page={page} onSaved={setPage} onStale={reload} />

      <Button asChild variant="outline" className="min-h-11 w-full justify-between">
        <Link href={ROUTES.org.messageTemplates(orgId)}>{MESSAGING_COPY.templatesLine(formatCount(page.approvedTemplates))}</Link>
      </Button>
    </div>
  );
}
