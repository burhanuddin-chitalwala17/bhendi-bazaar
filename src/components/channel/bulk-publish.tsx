"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { ActionBar } from "@/components/shared/action-bar";
import { EmptyState } from "@/components/shared/states/EmptyState";
import { LockedAction } from "@/components/subscriptions/locked-action";
import { FEATURE } from "@/components/subscriptions/features";
import { BULK_RUN_STATE, type BulkOverviewDTO, type BulkRunDTO } from "@server/channels/bulk-publish.types";
import { ROUTES } from "@server/shared/routes";
import { SOCIAL_PLATFORM } from "@server/channels/social/types";

import { BULK, SOURCE_LABEL } from "./bulk-publish-copy";
import { BulkFixStep } from "./bulk-fix-step";
import { BulkPagesStep, BulkReviewStep } from "./bulk-review";
import { BULK_STEP, isActive, isAllThere, openingStep, stepsFor, tickedCount, type BulkStep } from "./bulk-steps";
import { useBulkRun } from "./useBulkRun";
import { useMovedToReady } from "./useMovedToReady";

/**
 * The bulk page (bulk-publish ux.md): the bar of counts, then Fix, Pages and Review as one page with a stepper.
 * It fixes through readiness-fix's pages and sends through the run; it adds no second way to do either (Q3).
 */
export function BulkPublish({ orgId, overview, initialRun }: { orgId: string; overview: BulkOverviewDTO; initialRun: BulkRunDTO | null }) {
  const label = SOURCE_LABEL[overview.source];
  const router = useRouter();
  const bulk = useBulkRun(orgId, overview.source, label, initialRun);
  const [step, setStep] = useState<BulkStep>(() => openingStep(overview, initialRun));
  useMovedToReady(orgId, overview.source, overview.counts.ready);
  const steps = stepsFor(overview.source);
  const run = bulk.run;
  const reviews = step === BULK_STEP.PAGES || step === BULK_STEP.REVIEW;
  // A finished run keeps its done panel: only "Review again" starts the next one.
  const needsRun = reviews && run?.state !== BULK_RUN_STATE.DONE && !isActive(run) && overview.connected;
  const idle = bulk.busy === null;
  const { start } = bulk;

  // A step that reviews opens a run of what is true now; one still at work is answered instead (Q6).
  useEffect(() => {
    if (needsRun && idle) void start();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per step that needs a run, when nothing else is in flight
  }, [needsRun, idle]);

  // A finished send moves the bar's counts: read the page again.
  const done = run?.state === BULK_RUN_STATE.DONE;
  useEffect(() => {
    if (done) router.refresh();
  }, [done, router]);

  if (isAllThere(overview, run)) {
    return (
      <div className="flex flex-col gap-4">
        <CountsBar overview={overview} />
        <EmptyState
          title={overview.source === SOCIAL_PLATFORM.WHATSAPP ? BULK.emptyWhatsapp : BULK.empty(label)}
          description={BULK.emptyDescription}
          action={overview.source === SOCIAL_PLATFORM.WHATSAPP ? undefined : { label: BULK.viewListings, href: ROUTES.org.channelListings(orgId, overview.source) }}
        />
      </div>
    );
  }

  async function onSend() {
    const answer = await bulk.send();
    if (!answer) return;
    switch (answer.kind) {
      case "sent": return;
      case "say": return void toast.info(answer.text);
      case "reread": return void toast.info(answer.text);
      case "pages":
        toast.info(answer.text);
        return setStep(BULK_STEP.PAGES);
      case "review_again":
        toast.info(answer.text);
        return void bulk.start();
      case "reconnect":
        return void toast.error(answer.text, { action: { label: BULK.reconnect, onClick: () => router.push(ROUTES.org.channels(orgId)) } });
    }
  }

  const sending = run?.state === BULK_RUN_STATE.SENDING;
  const reviewing = run?.state === BULK_RUN_STATE.REVIEWING;
  return (
    <div className="flex flex-col gap-4 pb-28 md:pb-4">
      <CountsBar overview={overview} />
      {steps.length > 1 && (
        <nav aria-label={BULK.stepsLabel} className="flex gap-2">
          {steps.map((s, i) => (
            <Button
              key={s}
              type="button"
              variant={s === step ? "default" : "outline"}
              className="min-h-10 flex-1 md:flex-none"
              aria-current={s === step ? "step" : undefined}
              onClick={() => setStep(s)}
            >
              {`${i + 1} ${BULK.steps[s]}`}
            </Button>
          ))}
        </nav>
      )}
      {step === BULK_STEP.FIX && <BulkFixStep orgId={orgId} overview={overview} />}
      {reviews && !overview.connected && !isActive(run) && (
        <div className="flex flex-col items-start gap-2 rounded-card border bg-card p-4">
          <p className="text-small">{BULK.notConnected(label)}</p>
          <Button asChild className="min-h-10">
            <Link href={ROUTES.org.channels(orgId)}>{BULK.reconnect}</Link>
          </Button>
        </div>
      )}
      {step === BULK_STEP.PAGES && (overview.connected || isActive(run)) && <BulkPagesStep run={isActive(run) ? run : null} label={label} bulk={bulk} />}
      {step === BULK_STEP.REVIEW && (overview.connected || !!run) && (
        <BulkReviewStep orgId={orgId} overview={overview} run={run} bulk={bulk} />
      )}
      {sending && run && <p className="text-small text-muted-foreground">{BULK.canLeave}</p>}
      {step !== BULK_STEP.FIX && run && (sending || reviewing) && (
        <ActionBar
          className="-mx-4 md:mx-0"
          status={<span className="font-semibold text-foreground">{sending ? BULK.sending(run.progress.done, run.progress.of) : null}</span>}
        >
          {sending ? (
            <Button asChild variant="outline" className="min-h-10">
              <Link href={ROUTES.org.channelListings(orgId, overview.source)}>{BULK.viewListings}</Link>
            </Button>
          ) : (
            <LockedAction feature={FEATURE.CHANNELS} label={BULK.send(tickedCount(run))} className="min-h-10">
              <Button type="button" className="min-h-10" pending={bulk.busy === "send"} onClick={() => void onSend()}>
                {bulk.busy === "send" ? BULK.starting : BULK.send(tickedCount(run))}
              </Button>
            </LockedAction>
          )}
        </ActionBar>
      )}
      {run?.state === BULK_RUN_STATE.DONE && step === BULK_STEP.REVIEW && (
        <div className="flex flex-col items-start gap-2 rounded-card border bg-card p-4">
          <p className="text-small font-semibold">{BULK.sent(run.progress.done)}</p>
          <div className="flex flex-wrap gap-2">
            <Button asChild className="min-h-10">
              <Link href={ROUTES.org.channelListings(orgId, overview.source)}>{BULK.viewListings}</Link>
            </Button>
            <Button type="button" variant="outline" className="min-h-10" pending={bulk.busy === "start"} onClick={() => void bulk.start()}>
              {BULK.runAgain}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function CountsBar({ overview }: { overview: BulkOverviewDTO }) {
  return (
    <p className="rounded-card bg-muted px-4 py-3 text-small font-semibold tabular-nums" aria-live="polite">
      {BULK.bar(overview.counts)}
    </p>
  );
}
