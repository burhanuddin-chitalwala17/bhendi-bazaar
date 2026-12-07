import { formatCount } from "@/lib/format";
import { formatCurrency } from "@server/shared/money";
import {
  SPEND_STATE,
  TEMPLATE_STATUS,
  WEEKDAYS,
  type MessagingPageDTO,
  type NewTemplateInput,
  type ShopHours,
  type TemplateDTO,
} from "@server/campaigns/campaigns.types";
import { MESSAGING_COPY } from "./messaging-copy";

const COPY = MESSAGING_COPY;

export const SPEND_TONE = { OK: "ok", WARNING: "warning", DANGER: "danger" } as const;
export type SpendTone = (typeof SPEND_TONE)[keyof typeof SPEND_TONE];

/** The spend card's words, bar and action (ux.md "State matrix — Messaging settings"). */
export function spendView(page: MessagingPageDTO): { line: string; sub: string | null; tone: SpendTone; percent: number | null; action: string } {
  const { spend } = page;
  const used = spend.spentPaise + spend.reservedPaise;
  const spent = formatCurrency(used);
  const limit = spend.limitPaise === null ? "" : formatCurrency(spend.limitPaise);
  // Integer percent for the bar's width only; money stays in paise.
  const percent = spend.limitPaise ? Math.min(100, Math.floor((used * 100) / spend.limitPaise)) : null;
  const left = formatCount(page.marketingLeft ?? 0);
  switch (page.spendState) {
    case SPEND_STATE.FIRST_USE:
      return { line: COPY.spend.firstUse, sub: null, tone: SPEND_TONE.WARNING, percent: null, action: COPY.spend.setLimit };
    case SPEND_STATE.NO_LIMIT:
      return { line: COPY.spend.noLimit(spent), sub: null, tone: SPEND_TONE.OK, percent: null, action: COPY.spend.setALimit };
    case SPEND_STATE.AT_LIMIT:
      return { line: COPY.spend.atLimit(formatCount(spend.heldCount)), sub: COPY.spend.ofLimit(spent, limit), tone: SPEND_TONE.DANGER, percent, action: COPY.spend.raiseLimit };
    case SPEND_STATE.NEAR:
      return { line: COPY.spend.near(spent, limit, left), sub: null, tone: SPEND_TONE.WARNING, percent, action: COPY.spend.changeLimit };
    default:
      return { line: COPY.spend.ofLimit(spent, limit), sub: COPY.spend.left(left), tone: SPEND_TONE.OK, percent, action: COPY.spend.changeLimit };
  }
}

/** "10:00" → "10 am", "21:30" → "9:30 pm". */
export function clock(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}

/** "Mon–Sat 10 am–9 pm" (ux.md journey 4): runs of days with the same hours, closed days left out. */
export function hoursSummary(hours: ShopHours): string {
  const runs: string[] = [];
  let i = 0;
  while (i < WEEKDAYS.length) {
    const slot = hours[WEEKDAYS[i]];
    let j = i;
    while (j + 1 < WEEKDAYS.length && slot && hours[WEEKDAYS[j + 1]]?.open === slot.open && hours[WEEKDAYS[j + 1]]?.close === slot.close) j += 1;
    if (slot) {
      const days = i === j ? COPY.hours.days[WEEKDAYS[i]] : `${COPY.hours.days[WEEKDAYS[i]]}–${COPY.hours.days[WEEKDAYS[j]]}`;
      runs.push(`${days} ${clock(slot.open)}–${clock(slot.close)}`);
    }
    i = j + 1;
  }
  return runs.length ? runs.join(", ") : COPY.hours.closedAllWeek;
}

/** A template's status in ux.md's words; a rejection carries WhatsApp's reason. */
export function statusLine(t: Pick<TemplateDTO, "status" | "rejectionReason">): string {
  if (t.status === TEMPLATE_STATUS.REJECTED && t.rejectionReason) return COPY.templates.rejectedWhy(t.rejectionReason);
  return COPY.templates.status[t.status];
}

export function priceLine(t: Pick<TemplateDTO, "pricePaise" | "category">): string {
  return COPY.templates.price(formatCurrency(t.pricePaise), COPY.templates.kind[t.category]);
}

const PENDING: string[] = [TEMPLATE_STATUS.SUBMITTING, TEMPLATE_STATUS.IN_REVIEW];

/** "Submitting 12 starter templates · 8 of 12" while any starter waits on WhatsApp (ux.md Templates: First use). */
export function starterProgress(list: TemplateDTO[]): { done: number; total: number } | null {
  const starters = list.filter((t) => t.starterKey !== null && !t.archived);
  const waiting = starters.filter((t) => PENDING.includes(t.status)).length;
  return waiting === 0 ? null : { done: starters.length - waiting, total: starters.length };
}

/** Live templates by purpose, offers first, then the archived ones for the fold. */
export function groupTemplates(list: TemplateDTO[]) {
  const live = list.filter((t) => !t.archived);
  return {
    groups: (["MARKETING", "UTILITY"] as const)
      .map((category) => ({ category, items: live.filter((t) => t.category === category) }))
      .filter((g) => g.items.length > 0),
    archived: list.filter((t) => t.archived),
  };
}

/**
 * The editor's first values: empty, or a copy of `from` (Copy and edit, Edit and resubmit, Restore;
 * whatsapp-sending Q29). The footer is ours and is added again on submit, so it is not copied.
 */
export function draftFrom(from: TemplateDTO | null): NewTemplateInput {
  if (!from) return { title: "", language: "EN", category: "MARKETING", header: null, body: "", buttons: [] };
  return {
    title: COPY.editor.copyTitle(from.name.replace(/^bb_/, "").replace(/_/g, " ")),
    language: from.language,
    category: from.category,
    header: from.content.header,
    body: from.content.body,
    // A products button is our starter's alone (whatsapp-sending Q32): a shop's own template carries none.
    buttons: from.content.buttons.flatMap((b) => (b.kind === "PRODUCTS" ? [] : [{ ...b }])),
  };
}

/** The live preview: each `{{BLANK}}` filled with its sample value (ux.md journey 6). */
export function fillSample(text: string): string {
  return text.replace(/\{\{([A-Z_]+)\}\}/g, (whole, key: string) => (key in COPY.sample ? COPY.sample[key as keyof typeof COPY.sample] : whole));
}
