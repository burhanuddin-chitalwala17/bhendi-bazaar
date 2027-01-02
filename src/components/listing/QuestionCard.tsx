"use client";

import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Icon } from "@/components/ui/icon";
import { ResponsivePicker } from "@/components/shared/overlays/responsive-picker";
import { LockedAction } from "@/components/subscriptions/locked-action";
import type { Feature } from "@/components/subscriptions/features";
import { cn } from "@/lib/utils";
import { ANSWER } from "@server/listing/listing-facts";
import { QUESTION_COPY } from "./question-copy";

/** A question's permitted answer, or the typed one (a text, a number, a yes or no). */
export type CardAnswer = string | number | boolean;

export interface CardQuestion {
  key: string;
  label: string;
  /** `choice`, `text`, `number`, `boolean` or `measure`: how the answer is given. */
  answer: string;
  unit: string | null;
  options: ReadonlyArray<{ key: string; label: string }>;
}

/** Across-products mode: the products the one answer goes to, each ticked or not. */
export interface CardProducts {
  items: ReadonlyArray<{ id: string; name: string | null }>;
  ticked: ReadonlySet<string>;
  onToggle: (id: string) => void;
  untitled: string;
}

/** One-product mode (listing-chat): where this question sits in the walk. */
export interface CardDots {
  index: number;
  total: number;
}

/** One-product mode's moves between questions (listing-chat C4): Back, then Skip while unanswered and Next once answered. */
export interface CardNav {
  onBack: () => void;
  onForward: () => void;
}

export interface CardMatch {
  key: string;
  label: string;
  /** The question the answer fits when it is not this one (listing-chat: a typed answer may fit another open question). */
  fact?: { key: string; label: string };
  /** The device's id of the read that made it (listing-chat), passed back to `accept`. */
  askId?: string;
}

export interface CardOther {
  /** Reads a typed answer as one of the permitted ones; throws an `Error` whose message is shown. */
  read: (text: string) => Promise<CardMatch | null>;
  /** A paid read goes through its lock. */
  feature?: Feature;
  /** One product's chat shows a read answer back ("Fabric: Cotton?") and takes it only on Yes; across products it is taken at once. */
  confirm?: { words: (match: CardMatch, question: string) => string; yes: string; no: string; reading: string; miss: (question: string) => string };
  /** What Yes does with a confirmed answer, whichever question it fits; absent, the answer is taken for this one. */
  accept?: (match: CardMatch) => void;
  /** The box the typed answer goes in, when it has more than a field (the chat's microphone, voice-input V1); absent, a plain input. */
  renderBox?: (box: { value: string; onChange: (value: string) => void }) => ReactNode;
}

export interface QuestionCardProps {
  question: CardQuestion;
  /** The heading, worded by the caller: "Fabric — asked of 5 products", or the chat's own. */
  title: ReactNode;
  value: CardAnswer | null;
  onValue: (value: CardAnswer | null) => void;
  /** Present: across-products mode, with a tick list. Absent: one product, optionally with dots. */
  products?: CardProducts;
  dots?: CardDots;
  /** One-product mode: the lead line above the dots ("Buyers will want to know"). */
  lead?: string;
  /** One-product mode: Back and Skip or Next stand where Apply is, because picking an answer moves on. */
  nav?: CardNav;
  other?: CardOther;
  /** "Not sure": the caller decides what it writes (nothing, in both modes). */
  onNotSure?: () => void;
  applyLabel: string;
  busy: boolean;
  onApply: () => void;
  /** The caller's failure line under the button. */
  error?: string | null;
}

/** A read still out after this long says so (listing-chat C4 Slow). */
export const READ_SLOW_MS = 3_000;
/** More answers than this and the chips become one searchable dropdown (B5 Many items; auto-listing). */
export const CHIPS_BEFORE_SEARCH = 6;
/** Product names listed before "+{n} more" (B5 Long content). */
export const NAMES_SHOWN = 5;

/**
 * One question and its answers: chips for a choice, a box for a number or text, "Not sure" and "Other", an apply button that is
 * never dead. Across products it carries a tick list and applies to the ticked ones at once (bulk-photo-drop B5); for one product
 * it takes dots instead (listing-chat). The words of the heading and button come from the caller.
 */
export function QuestionCard({ question, title, value, onValue, products, dots, lead, nav, other, onNotSure, applyLabel, busy, onApply, error }: QuestionCardProps) {
  const [hint, setHint] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [backed, setBacked] = useState<CardMatch | null>(null);
  const [slow, setSlow] = useState(false);

  const choose = (next: CardAnswer | null) => {
    setHint(null);
    setReadError(null);
    onValue(next);
  };

  const tap = () => {
    if (value === null) return setHint(QUESTION_COPY.pickFirst);
    if (products && products.ticked.size === 0) return setHint(QUESTION_COPY.tickOne);
    setHint(null);
    onApply();
  };

  const read = async () => {
    if (!other || typed.trim() === "") return;
    setReading(true);
    setReadError(null);
    const timer = setTimeout(() => setSlow(true), READ_SLOW_MS);
    try {
      const match = await other.read(typed.trim());
      if (!match) return setReadError(other.confirm ? other.confirm.miss(question.label) : QUESTION_COPY.noMatch(question.label));
      if (other.confirm) return setBacked(match);
      choose(match.key);
      setAsking(false);
      setTyped("");
    } catch (failure) {
      setReadError(failure instanceof Error ? failure.message : QUESTION_COPY.readFailed);
    } finally {
      clearTimeout(timer);
      setSlow(false);
      setReading(false);
    }
  };

  const answerBack = (yes: boolean) => {
    if (yes && backed) {
      if (other?.accept) other.accept(backed);
      else choose(backed.key);
      setAsking(false);
      setTyped("");
    }
    setBacked(null);
  };

  const options = question.options.filter((o) => o.label.toLowerCase().includes(search.trim().toLowerCase()));
  const names = products ? (showAll ? products.items : products.items.slice(0, NAMES_SHOWN)) : [];

  return (
    <section className="space-y-3 rounded-card border border-border bg-card p-4" aria-label={question.label}>
      {lead && <p className="text-small text-muted-foreground">{lead}</p>}
      {dots && (
        <div className="space-y-1.5">
          <p className="text-caption text-muted-foreground">{QUESTION_COPY.dotsOf(dots.index + 1, dots.total)}</p>
          <ol className="flex gap-1.5" aria-hidden="true">
            {Array.from({ length: dots.total }, (_, i) => (
              <li key={i} aria-current={i === dots.index ? "step" : undefined} className={cn("size-2 rounded-full", i === dots.index ? "bg-primary" : "bg-muted")} />
            ))}
          </ol>
        </div>
      )}
      <h3 className="text-label font-semibold text-foreground">{title}</h3>

      {products && (
        <ul className="space-y-0.5" aria-label={QUESTION_COPY.products}>
          {names.map((p) => (
            <li key={p.id}>
              <Checkbox label={p.name?.trim() || products.untitled} checked={products.ticked.has(p.id)} onChange={() => { setHint(null); products.onToggle(p.id); }} />
            </li>
          ))}
          {!showAll && products.items.length > NAMES_SHOWN && (
            <li>
              <Button type="button" size="sm" variant="ghost" onClick={() => setShowAll(true)}>{QUESTION_COPY.more(products.items.length - NAMES_SHOWN)}</Button>
            </li>
          )}
        </ul>
      )}

      {question.answer === ANSWER.CHOICE && question.options.length > CHIPS_BEFORE_SEARCH && (
        <AnswerCombobox label={question.label} options={question.options} value={typeof value === "string" ? value : null} disabled={busy} onChoose={(key) => choose(key)} />
      )}
      <div className="flex flex-wrap gap-2">
        {question.answer === ANSWER.CHOICE && question.options.length <= CHIPS_BEFORE_SEARCH &&
          options.map((o) => <Chip key={o.key} pressed={value === o.key} disabled={busy} onClick={() => choose(o.key)}>{o.label}</Chip>)}
        {question.answer === "boolean" && (
          <>
            <Chip pressed={value === true} onClick={() => choose(true)}>{QUESTION_COPY.yes}</Chip>
            <Chip pressed={value === false} onClick={() => choose(false)}>{QUESTION_COPY.no}</Chip>
          </>
        )}
        {onNotSure && <Chip pressed={false} disabled={busy} onClick={onNotSure}>{QUESTION_COPY.notSure}</Chip>}
        {question.answer === ANSWER.CHOICE && other && (
          other.feature ? (
            <LockedAction feature={other.feature} label={QUESTION_COPY.other} variant="outline" size="sm" className="min-h-10">
              <Chip pressed={asking} onClick={() => setAsking((open) => !open)}>{QUESTION_COPY.other}</Chip>
            </LockedAction>
          ) : (
            <Chip pressed={asking} onClick={() => setAsking((open) => !open)}>{QUESTION_COPY.other}</Chip>
          )
        )}
      </div>

      {(question.answer === "text" || question.answer === "number" || question.answer === "measure") && (
        <div className="flex items-center gap-2">
          <Input
            aria-label={QUESTION_COPY.typedAnswer}
            type={question.answer === "text" ? "text" : "number"}
            inputMode={question.answer === "text" ? "text" : "decimal"}
            value={value === null ? "" : String(value)}
            onChange={(e) => choose(e.target.value === "" ? null : question.answer === "text" ? e.target.value : Number(e.target.value))}
          />
          {question.unit && <span className="text-small text-muted-foreground">{question.unit}</span>}
        </div>
      )}

      {asking && other && (
        <div className="space-y-2">
          {other.renderBox ? other.renderBox({ value: typed, onChange: setTyped }) : <Input aria-label={QUESTION_COPY.otherLabel} value={typed} onChange={(e) => setTyped(e.target.value)} />}
          {backed && other.confirm ? (
            <div className="space-y-2">
              <p role="status" className="text-body text-foreground">{other.confirm.words(backed, question.label)}</p>
              <div className="flex gap-2">
                <Button type="button" size="sm" className="min-h-10" onClick={() => answerBack(true)}>{other.confirm.yes}</Button>
                <Button type="button" size="sm" variant="outline" className="min-h-10" onClick={() => answerBack(false)}>{other.confirm.no}</Button>
              </div>
            </div>
          ) : (
            <Button type="button" size="sm" variant="outline" pending={reading} onClick={() => void read()}>{QUESTION_COPY.otherRead}</Button>
          )}
          {slow && other.confirm && <p role="status" className="text-small text-muted-foreground">{other.confirm.reading}</p>}
          {readError && <p role="alert" className="text-small text-destructive">{readError}</p>}
        </div>
      )}

      {hint && <p role="status" className="text-small text-muted-foreground">{hint}</p>}
      {error && <p role="alert" className="text-small text-destructive">{error}</p>}
      {nav ? (
        <div className="flex items-center justify-between gap-2">
          <Button type="button" variant="ghost" size="sm" className="min-h-10" onClick={nav.onBack}>{QUESTION_COPY.back}</Button>
          <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={nav.onForward}>{value === null ? QUESTION_COPY.skip : QUESTION_COPY.next}</Button>
        </div>
      ) : (
        <Button type="button" pending={busy} onClick={tap}>{applyLabel}</Button>
      )}
    </section>
  );
}

function Chip({ pressed, onClick, disabled, children }: { pressed: boolean; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <Button type="button" size="sm" variant={pressed ? "default" : "outline"} aria-pressed={pressed} className="min-h-10" disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  );
}

/** Type to narrow, pick from the list: a combobox for a question with many permitted answers. */
function AnswerCombobox({ label, options, value, disabled, onChoose }: { label: string; options: ReadonlyArray<{ key: string; label: string }>; value: string | null; disabled?: boolean; onChoose: (key: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const labelId = useId();
  const valueId = useId();
  const chosen = options.find((o) => o.key === value) ?? null;
  const needle = query.trim().toLowerCase();
  const matches = needle ? options.filter((o) => o.label.toLowerCase().includes(needle)) : options;
  return (
    <ResponsivePicker
      open={open}
      onOpenChange={(next) => { setOpen(next); if (!next) setQuery(""); }}
      title={label}
      className="w-80"
      trigger={
        <Button type="button" variant="outline" role="combobox" aria-expanded={open} aria-labelledby={`${labelId} ${valueId}`} disabled={disabled} className="h-auto min-h-10 w-full justify-between whitespace-normal py-2 text-left">
          <span id={labelId} className="sr-only">{label}</span>
          <span id={valueId} className={chosen ? "text-foreground" : "text-muted-foreground"}>{chosen?.label ?? QUESTION_COPY.searchAnswers}</span>
          <Icon name="expand" size="sm" />
        </Button>
      }
    >
      <Input type="search" autoFocus aria-label={QUESTION_COPY.searchAnswers} placeholder={QUESTION_COPY.searchAnswers} value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul role="listbox" aria-label={label} className="max-h-64 space-y-0.5 overflow-y-auto">
        {matches.map((o) => (
          <li key={o.key} role="option" aria-selected={o.key === value}>
            <Button type="button" variant={o.key === value ? "secondary" : "ghost"} className="h-auto min-h-10 w-full justify-start whitespace-normal py-2 text-left" onClick={() => { onChoose(o.key); setOpen(false); setQuery(""); }}>
              {o.label}
            </Button>
          </li>
        ))}
        {matches.length === 0 && <li className="px-2 py-2 text-small text-muted-foreground">{QUESTION_COPY.noMatchShort}</li>}
      </ul>
    </ResponsivePicker>
  );
}
