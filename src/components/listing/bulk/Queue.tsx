"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { ActionBar } from "@/components/shared/action-bar";
import { EmptyState } from "@/components/shared/states/EmptyState";
import { ResourceList, type ResourceColumn } from "@/components/shared/resource-list";
import { StatusBadge } from "@/components/shared/badges/StatusBadge";
import { formatCurrency } from "@/lib/format";
import { ROUTES } from "@server/shared/routes";
import { ROW_STATE, type BatchRowDTO, type ListingBatchDTO } from "@server/listing/bulk/batch.types";
import type { ActiveClock } from "./active-clock";
import { batchRowHref } from "./batch-links";
import { BULK_COPY } from "./bulk-copy";
import { batchDate, rupeesWords } from "./bulk-format";
import { QueueCards } from "./QueueCards";
import { SelectionSaleSheet } from "./SelectionSaleSheet";
import { SelectionValueSheet } from "./SelectionValueSheet";
import type { PickLocation } from "./ValueCard";
import { FILTER, FILTER_FROM, filterRows, noSuggestionBanner, readyIds, rowWords, visibleRows, type QueueFilter } from "./queue-rows";
import { useAdoptedVersions } from "./useAdoptedVersions";
import { useBatchAnswers } from "./useBatchAnswers";
import { useNow } from "./useNow";
import { useRetrySuggestion } from "./useRetrySuggestion";
import { useSelectionSale } from "./useSelectionSale";
import { useSelectionValues } from "./useSelectionValues";

interface Props {
  orgId: string;
  batch: ListingBatchDTO;
  locations: readonly PickLocation[];
  refresh: () => Promise<unknown>;
  /** A row the shop came back from (Back to batch): scrolled to once it is on screen. */
  scrollTo: string | null;
  /** The one clock of this visit (the screen's), so a close adds only what no command has sent. */
  clock: ActiveClock;
}

/** B4 "The queue": header, summary, the cards, the rows with ticks, and Put on sale for what is ticked (R5 to R10, A5 to A8). */
export function Queue({ orgId, batch, locations, refresh, scrollTo, clock }: Props) {
  const versions = useAdoptedVersions();
  const common = { orgId, batchId: batch.id, refresh, clock, versions };
  const answers = useBatchAnswers(common);
  const values = useSelectionValues(common);
  const sale = useSelectionSale(common);
  const retry = useRetrySuggestion(orgId, batch.id, refresh);
  const now = useNow(15_000);

  const rows = useMemo(() => visibleRows(batch.rows), [batch.rows]);
  const [filter, setFilter] = useState<QueueFilter>(FILTER.ALL);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [selling, setSelling] = useState(false);
  const [hint, setHint] = useState(false);
  const shown = useMemo(() => filterRows(rows, filter), [rows, filter]);
  const productId = (row: BatchRowDTO) => row.product?.id ?? row.group.id;
  const banner = noSuggestionBanner(rows);

  const scrolled = useRef(false);
  useEffect(() => {
    if (!scrollTo || scrolled.current) return;
    const target = document.querySelector(`[data-row="${CSS.escape(scrollTo)}"]`);
    if (!target) return;
    scrolled.current = true;
    target.scrollIntoView({ block: "center" });
  }, [scrollTo, rows.length]);

  // What left the queue (put on sale elsewhere, removed) drops out of the ticks.
  const live = useMemo(() => new Set(rows.flatMap((r) => (r.product && r.state !== ROW_STATE.ON_SALE ? [r.product.id] : []))), [rows]);
  const tickedNow = useMemo(() => [...ticked].filter((id) => live.has(id)), [ticked, live]);

  if (batch.finished) {
    return <EmptyState title={BULK_COPY.queue.allDone} description="" action={{ label: BULK_COPY.queue.backToProducts, href: ROUTES.org.products(orgId) }} />;
  }

  const columns: ResourceColumn<BatchRowDTO>[] = [
    {
      key: "name",
      label: BULK_COPY.queue.products,
      phone: "title",
      cell: (row) => <span className="line-clamp-1 break-words">{row.product?.name?.trim() || BULK_COPY.queue.untitled}</span>,
    },
    {
      key: "state",
      label: "",
      phone: "meta",
      cell: (row) => {
        const words = rowWords(row, now);
        return (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <StatusBadge tone={words.tone}>{words.label}</StatusBadge>
            {words.detail && <span>{words.detail}</span>}
            {row.product?.price != null && row.state !== ROW_STATE.ON_SALE && <span>{formatCurrency(row.product.price)}</span>}
          </span>
        );
      },
    },
    {
      key: "actions",
      label: "",
      phone: "trailing",
      cell: (row) => {
        const words = rowWords(row, now);
        return words.retry ? (
          <span className="flex flex-col items-end gap-1">
            <Button type="button" size="sm" variant="outline" pending={retry.busy === row.group.id} onClick={() => void retry.retry(row.group.id)}>{BULK_COPY.queue.tryAgain}</Button>
            {retry.failed === row.group.id && <span role="alert" className="text-caption text-destructive">{BULK_COPY.queue.retryFailed}</span>}
          </span>
        ) : null;
      },
    },
  ];

  const tickReady = () => {
    setHint(false);
    setTicked(new Set(readyIds(rows)));
  };
  // The counts are read again as the sheet opens (B7 Stale).
  const openSale = async () => {
    if (tickedNow.length === 0) return setHint(true);
    setHint(false);
    await refresh();
    setSelling(true);
  };
  const tickedRows = tickedNow.flatMap((id) => {
    const row = rows.find((r) => r.product?.id === id);
    return row?.product ? [{ productId: id, version: row.product.version, ready: row.state === ROW_STATE.READY }] : [];
  });
  const pricesLine = values.confirmed ? BULK_COPY.sale.prices(rupeesWords(values.confirmed.rupees), values.confirmed.family.colours, values.confirmed.family.name) : null;

  return (
    <section className="space-y-4" aria-live="polite">
      <div className="space-y-1">
        <h2 className="text-title font-semibold text-foreground">{BULK_COPY.queue.header(batchDate(batch.startedAt), batch.summary.products)}</h2>
        <p className="text-small text-muted-foreground">{BULK_COPY.queue.summary(batch.summary.ready, batch.summary.needs, batch.summary.writing)}</p>
      </div>
      {banner && <p role="status" className="rounded-card border border-warning/40 bg-warning/10 p-3 text-small text-foreground">{banner}</p>}

      <QueueCards batch={batch} answers={answers} locations={locations} onReviewValue={values.open} />

      {rows.length >= FILTER_FROM && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={BULK_COPY.queue.filterLabel}>
          {(Object.values(FILTER) as QueueFilter[]).map((key) => (
            <Button key={key} type="button" size="sm" variant={filter === key ? "default" : "outline"} aria-pressed={filter === key} className="min-h-10" onClick={() => setFilter(key)}>
              {BULK_COPY.queue.filters[key]}
            </Button>
          ))}
        </div>
      )}

      <ResourceList
        label={BULK_COPY.queue.products}
        rows={shown}
        rowKey={productId}
        rowId={(row) => row.product?.id ?? ""}
        rowLabel={(row) => row.product?.name?.trim() || BULK_COPY.queue.untitled}
        columns={columns}
        rowHref={(row) => (row.product ? (row.state === ROW_STATE.ON_SALE ? ROUTES.org.product(orgId, row.product.id) : batchRowHref(orgId, row.product.id)) : "")}
        sortParams={{ by: "sort", order: "order" }}
        selection={{ selected: new Set(tickedNow), onChange: (next) => { setHint(false); setTicked(next); } }}
        thumbnail={(row) =>
          row.product?.thumbnail ? (
            <Image src={row.product.thumbnail} alt="" width={48} height={48} sizes="48px" className="size-12 rounded-field object-cover" />
          ) : (
            <span className="flex size-12 items-center justify-center rounded-field bg-muted"><Icon name="photo" size="md" tone="muted" /></span>
          )
        }
        empty={{ title: BULK_COPY.queue.allDone, description: "", action: { label: BULK_COPY.queue.backToProducts, href: ROUTES.org.products(orgId) } }}
      />

      <ActionBar
        status={hint || tickedNow.length === 0 ? <span role="status">{hint ? BULK_COPY.queue.tickToSell : ""}</span> : undefined}
      >
        {readyIds(rows).length > 0 && <Button type="button" variant="outline" onClick={tickReady}>{BULK_COPY.queue.putReady}</Button>}
        <Button type="button" size="lg" onClick={() => void openSale()}>{BULK_COPY.queue.putN(tickedNow.length)}</Button>
      </ActionBar>

      <SelectionValueSheet values={values} />
      <SelectionSaleSheet
        orgId={orgId}
        open={selling}
        onClose={() => setSelling(false)}
        ticked={tickedRows}
        sale={sale}
        pricesLine={pricesLine}
        onFinishOthers={() => { setFilter(FILTER.NEEDS); setTicked(new Set()); }}
      />
    </section>
  );
}

