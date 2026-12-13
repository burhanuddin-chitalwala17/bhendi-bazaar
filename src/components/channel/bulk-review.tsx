"use client";

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  BULK_RUN_ACTION,
  BULK_RUN_STATE,
  type BulkOverviewDTO,
  type BulkRunAction,
  type BulkRunDTO,
  type BulkRunItemDTO,
} from "@server/channels/bulk-publish.types";
import { ROUTES } from "@server/shared/routes";

import { BULK } from "./bulk-publish-copy";
import { pageCounts } from "./bulk-steps";
import type { useBulkRun } from "./useBulkRun";

type Bulk = ReturnType<typeof useBulkRun>;
const PAGE = 50;

/** Step 2 (R3, Q2): each new listing's suggested page, all accepted in one tap or any one changed; Flipkart says why it has none. */
export function BulkPagesStep({ run, label, bulk }: { run: BulkRunDTO | null; label: string; bulk: Bulk }) {
  if (run && !run.createsHere) return <p className="text-small text-muted-foreground">{BULK.noNewHere(label)}</p>;
  if (!run) return <p className="text-small text-muted-foreground">{BULK.checking}</p>;
  if (run.state === BULK_RUN_STATE.SUGGESTING) {
    return <p className="text-small text-muted-foreground" aria-live="polite">{BULK.suggesting(run.suggested.done, run.suggested.of)}</p>;
  }
  const creates = run.items.filter((i) => i.action === BULK_RUN_ACTION.CREATE);
  const { offer, fresh } = pageCounts(run);
  const editable = run.state === BULK_RUN_STATE.REVIEWING;
  return (
    <section className="flex flex-col gap-3">
      <p className="text-small font-semibold">{BULK.pagesLine(offer, fresh, label)}</p>
      {editable && creates.some((i) => i.page && !i.page.chosen) && (
        <Button type="button" className="min-h-10 self-start" pending={bulk.busy === "accept_all"} onClick={() => void bulk.change({ kind: "accept_all" }, "accept_all")}>
          {BULK.acceptAll}
        </Button>
      )}
      <Paged items={creates}>
        {(item) => <PageRow item={item} bulk={bulk} editable={editable} />}
      </Paged>
    </section>
  );
}

function PageRow({ item, bulk, editable }: { item: BulkRunItemDTO; bulk: Bulk; editable: boolean }) {
  const page = item.page;
  const choose = (mode: "offer" | "new") =>
    void bulk.change({ kind: "page", productId: item.productId, mode, targetExternalId: mode === "offer" ? page?.externalId ?? null : null }, `page:${item.productId}`);
  return (
    <div className="flex flex-col gap-2 p-3 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="break-words text-small font-medium">{item.name}</p>
        {page?.mode === "offer" && page.title && <p className="break-words text-caption text-muted-foreground">{page.title}</p>}
        {page?.family && <p className="text-caption text-muted-foreground">{BULK.family}</p>}
        {page?.chosen && <p className="text-caption text-muted-foreground">{BULK.chosen}</p>}
      </div>
      {editable && page && !page.family && (
        <div className="flex flex-wrap gap-2">
          {page.externalId && (
            <Button type="button" variant={page.mode === "offer" ? "default" : "outline"} className="min-h-10" onClick={() => choose("offer")}>
              {BULK.sellHere}
            </Button>
          )}
          <Button type="button" variant={page.mode === "new" ? "default" : "outline"} className="min-h-10" onClick={() => choose("new")}>
            {BULK.newPage}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Step 3 (R4, Q1): new listings, changes and what is left out, every product ticked by default and untickable. */
export function BulkReviewStep({ orgId, overview, run, bulk }: { orgId: string; overview: BulkOverviewDTO; run: BulkRunDTO | null; bulk: Bulk }) {
  if (!run) return <p className="text-small text-muted-foreground">{BULK.checking}</p>;
  if (run.state === BULK_RUN_STATE.SUGGESTING) {
    return <p className="text-small text-muted-foreground" aria-live="polite">{BULK.suggesting(run.suggested.done, run.suggested.of)}</p>;
  }
  const editable = run.state === BULK_RUN_STATE.REVIEWING;
  const groups: Array<{ action: BulkRunAction; title: string }> = [
    { action: BULK_RUN_ACTION.CREATE, title: BULK.groups.create },
    { action: BULK_RUN_ACTION.UPDATE, title: BULK.groups.update },
  ];
  return (
    <div className="flex flex-col gap-4">
      {groups.map(({ action, title }) => {
        const items = run.items.filter((i) => i.action === action);
        if (items.length === 0) return null;
        const all = items.every((i) => i.ticked);
        return (
          <section key={action} className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-title font-semibold">{`${title} · ${items.length}`}</h2>
              {editable && (
                <Checkbox
                  label={BULK.tickGroup(title)}
                  hideLabel
                  className="mt-0"
                  checked={all}
                  onChange={() => void bulk.change({ kind: "tick", ticked: !all, action }, `tick:${action}`)}
                />
              )}
            </div>
            <Paged items={items}>
              {(item) => <ReviewRow orgId={orgId} source={overview.source} item={item} bulk={bulk} editable={editable} />}
            </Paged>
          </section>
        );
      })}
      {overview.counts.needsFix + overview.counts.leftOut > 0 && (
        <section className="flex flex-col gap-1">
          <h2 className="text-title font-semibold">{`${BULK.groups.leftOut} · ${overview.counts.needsFix + overview.counts.leftOut}`}</h2>
          <p className="text-small text-muted-foreground">{BULK.leftOutLine(overview.counts.needsFix, overview.counts.leftOut)}</p>
        </section>
      )}
    </div>
  );
}

function ReviewRow({ orgId, source, item, bulk, editable }: { orgId: string; source: string; item: BulkRunItemDTO; bulk: Bulk; editable: boolean }) {
  return (
    <div className="flex items-center gap-3 p-3">
      {editable && (
        <Checkbox
          label={BULK.tick(item.name)}
          hideLabel
          className="mt-0"
          checked={item.ticked}
          onChange={() => void bulk.change({ kind: "tick", ticked: !item.ticked, productIds: [item.productId] }, `tick:${item.productId}`)}
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="break-words text-small font-medium">{item.name}</p>
        {item.fields.length > 0 && <p className="break-words text-caption text-muted-foreground">{BULK.changes(item.fields)}</p>}
        {item.reason && <p className="text-caption text-muted-foreground">{BULK.reasons[item.reason]}</p>}
      </div>
      {item.action === BULK_RUN_ACTION.UPDATE && (
        <Button asChild variant="link" size="sm" className="h-auto min-h-10 shrink-0 p-0">
          <Link href={ROUTES.org.productListing(orgId, item.productId, source)}>{BULK.seeChanges}</Link>
        </Button>
      )}
    </div>
  );
}

/** ux.md "Many items": a group shows 50 at a time. */
function Paged({ items, children }: { items: BulkRunItemDTO[]; children: (item: BulkRunItemDTO) => React.ReactNode }) {
  const [shown, setShown] = useState(PAGE);
  return (
    <>
      <ul className="flex flex-col divide-y divide-border rounded-card border bg-card">
        {items.slice(0, shown).map((item) => (
          <li key={item.productId}>{children(item)}</li>
        ))}
      </ul>
      {items.length > shown && (
        <Button type="button" variant="outline" size="sm" className="min-h-10 self-start" onClick={() => setShown((n) => n + PAGE)}>
          {BULK.showMore}
        </Button>
      )}
    </>
  );
}
