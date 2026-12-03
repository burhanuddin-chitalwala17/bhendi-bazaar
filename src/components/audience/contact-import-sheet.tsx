"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { FormDialog } from "@/components/shared/overlays/form-dialog";
import { MAX_IMPORT_ROWS, type ColumnMatch, type ImportPreviewDTO } from "@server/audience/contact-import.types";
import { AUDIENCE_COPY, IMPORT_COPY } from "./audience-copy";
import { useContactImport } from "./useContactImport";

const ACCEPT = ".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function ColumnPicker({ preview, onMatch }: { preview: ImportPreviewDTO; onMatch: (columns: ColumnMatch) => void }) {
  const current: ColumnMatch = preview.columns ?? { phone: "", name: null, email: null };
  const field = (key: keyof ColumnMatch, optional: boolean) => (
    <div key={key} className="space-y-1">
      <Label htmlFor={`import-${key}`}>{IMPORT_COPY.column[key]}</Label>
      <Select
        id={`import-${key}`}
        value={current[key] ?? ""}
        onChange={(e) => {
          const value = e.target.value || null;
          const next = { ...current, [key]: value };
          if (next.phone) onMatch({ phone: next.phone, name: next.name, email: next.email });
        }}
      >
        <option value="">{optional ? IMPORT_COPY.noColumn : IMPORT_COPY.chooseColumn}</option>
        {preview.headers.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </Select>
    </div>
  );
  return <div className="grid gap-3 md:grid-cols-3">{[field("phone", false), field("name", true), field("email", true)]}</div>;
}

function Preview({ preview }: { preview: ImportPreviewDTO }) {
  return (
    <div className="space-y-2">
      <p className="text-body font-semibold tabular-nums">{IMPORT_COPY.counts(preview.total, preview.valid, preview.skipped)}</p>
      {preview.stopped > 0 && <p className="text-small text-muted-foreground">{IMPORT_COPY.stopped(preview.stopped)}</p>}
      <ul className="divide-y divide-border rounded-card border border-border">
        {preview.samples.map((s, i) => (
          <li key={i} className="flex justify-between gap-3 px-3 py-2 text-small">
            <span>{s.name ?? AUDIENCE_COPY.noName}</span>
            <span className="tabular-nums text-muted-foreground">{AUDIENCE_COPY.masked(s.last4)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** ⋯ → Add contacts from a file (ux.md journey 3, R4, A3): pick, match the columns, see the counts, Add. */
export function ContactImportSheet({ orgId }: { orgId: string }) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const flow = useContactImport(orgId, () => setOpen(false));
  const { preview } = flow;
  const tooMany = !!preview && preview.total > MAX_IMPORT_ROWS;
  const canAdd = !!preview?.columns && !tooMany && preview.valid > 0;

  const close = (next: boolean) => {
    setOpen(next);
    if (!next) flow.reset();
  };

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="lg" shape="icon" aria-label={IMPORT_COPY.more}>
            <Icon name="more" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setOpen(true)}>
            <Icon name="upload" />
            {IMPORT_COPY.open}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FormDialog open={open} onOpenChange={close} title={IMPORT_COPY.open} description={IMPORT_COPY.ready}>
        <div className="space-y-4 pt-2">
          <input ref={input} type="file" accept={ACCEPT} className="sr-only" onChange={(e) => flow.pick(e.target.files?.[0] ?? null)} />
          <Button type="button" variant="outline" onClick={() => input.current?.click()}>
            <Icon name="file" />
            {flow.file?.name ?? IMPORT_COPY.pick}
          </Button>
          {flow.reading && (
            <p aria-live="polite" className="flex items-center gap-2 text-small text-muted-foreground">
              <Spinner />
              {IMPORT_COPY.reading}
            </p>
          )}
          {preview && !flow.reading && (
            <>
              {tooMany ? (
                <p role="alert" className="text-small text-destructive">
                  {IMPORT_COPY.tooMany}
                </p>
              ) : (
                <>
                  {!preview.columns && (
                    <p role="alert" className="text-small text-destructive">
                      {IMPORT_COPY.noPhone}
                    </p>
                  )}
                  <ColumnPicker preview={preview} onMatch={flow.match} />
                  {preview.columns && <Preview preview={preview} />}
                </>
              )}
            </>
          )}
          <div className="flex flex-col gap-2 md:flex-row-reverse">
            <Button type="button" size="lg" disabled={!canAdd} pending={flow.adding} onClick={flow.add}>
              {flow.adding ? IMPORT_COPY.adding : IMPORT_COPY.add(preview?.valid ?? 0)}
            </Button>
            <Button type="button" variant="outline" size="lg" onClick={() => close(false)}>
              {IMPORT_COPY.cancel}
            </Button>
          </div>
        </div>
      </FormDialog>
    </>
  );
}
