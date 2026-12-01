import { RETURNS_PRESET_LABEL, type ReturnsPreset } from "@server/catalog/shop-details.types";
import { WEEKDAYS, type ShopHours } from "@server/campaigns/campaigns.types";
import { AUTOMATIONS_COPY as COPY } from "./automations-copy";
import { ANSWER_SOURCE, GREETING_LANGUAGE, QUESTION, type AnswerSource, TALK_BUTTON, questionButton, type AutoReplyQuestion, type GreetingLanguage, type QuestionId } from "./auto-replies.types";

/** Pure words of automatic replies (enquiry-autoreplies D3, D4, D6): answers from the shop's live settings, the greeting, the away and handover lines. */

/** What the shop has told us that an answer can be drawn from; read at send time, never stored (D4). */
export interface AnswerSources {
  shopName: string | null;
  storeUrl: string | null;
  location: string | null;
  returnsPreset: ReturnsPreset | null;
  promiseNote: string | null;
}

const fill = (template: string, values: Record<string, string>) => template.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);

/** The answer the shop's settings give, or null: COD and delivery have no setting yet, so only the shop's own words answer them (Q8). */
export function sourcedAnswer(id: QuestionId, sources: AnswerSources): string | null {
  switch (id) {
    case QUESTION.RETURNS: {
      if (!sources.returnsPreset) return null;
      const promise = RETURNS_PRESET_LABEL[sources.returnsPreset];
      return sources.promiseNote ? fill(COPY.answerReturnsNote, { promise, note: sources.promiseNote }) : fill(COPY.answerReturns, { promise });
    }
    case QUESTION.WHERE:
      return sources.location ? fill(COPY.answerWhere, { location: sources.location }) : null;
    case QUESTION.HOW_TO_ORDER:
      return sources.storeUrl ? fill(COPY.answerHowToOrder, { url: sources.storeUrl }) : null;
    default:
      return null;
  }
}

/** The shop's rewording wins (Q3); otherwise its settings' answer; null means the question is not offered (R4). */
export function answerFor(question: Pick<AutoReplyQuestion, "id" | "wording">, sources: AnswerSources): string | null {
  return question.wording ?? sourcedAnswer(question.id, sources);
}

export function offeredQuestions(questions: readonly AutoReplyQuestion[], sources: AnswerSources): Array<{ id: QuestionId; keywords: readonly string[] }> {
  return questions.filter((q) => q.enabled && answerFor(q, sources) !== null).map(({ id, keywords }) => ({ id, keywords }));
}

/** India has no daylight saving, so IST is a fixed offset. */
const IST_OFFSET_MS = 330 * 60_000;
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

function clock(hhmm: string): string {
  const minutes = minutesOf(hhmm);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? COPY.am : COPY.pm}`;
}

/**
 * Whether the shop is open now, by its hours in IST, and if not when it opens next ("10 am", "10 am tomorrow",
 * "10 am on Monday"); null when no day has hours, so no time is ever promised the shop has not set (ux).
 */
export function openingOf(hours: ShopHours, now: Date): { open: boolean; from: string | null } {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const today = (ist.getUTCDay() + 6) % 7;
  const minute = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const todays = hours[WEEKDAYS[today]];
  if (todays && minutesOf(todays.open) <= minute && minute < minutesOf(todays.close)) return { open: true, from: null };
  if (todays && minute < minutesOf(todays.open)) return { open: false, from: clock(todays.open) };
  for (let ahead = 1; ahead <= 7; ahead++) {
    const day = WEEKDAYS[(today + ahead) % 7];
    const next = hours[day];
    if (!next) continue;
    const time = clock(next.open);
    return { open: false, from: ahead === 1 ? fill(COPY.tomorrow, { time }) : fill(COPY.onDay, { time, day: COPY.days[day] }) };
  }
  return { open: false, from: null };
}

const DEVANAGARI = /\p{Script=Devanagari}/u;

/** The greeting's language: Hindi when the buyer wrote in Devanagari, else English (Q10). */
export function languageOf(text: string | null): GreetingLanguage {
  return text && DEVANAGARI.test(text) ? GREETING_LANGUAGE.HI : GREETING_LANGUAGE.EN;
}

export function greetingText(input: { greeting: { en: string; hi: string }; language: GreetingLanguage; personName: string | null; shopName: string | null; from: string | null; open: boolean }): string {
  const template = input.language === GREETING_LANGUAGE.HI ? input.greeting.hi : input.greeting.en;
  const greeting = fill(template, { name: input.personName?.trim() || COPY.nameFallback, shop: input.shopName?.trim() || COPY.shopFallback });
  return !input.open && input.from ? `${greeting}\n\n${fill(COPY.away, { time: input.from })}` : greeting;
}

/** "Someone will reply…" (R6): from the opening time outside hours, else as soon as they can. */
export function handoverText(opening: { open: boolean; from: string | null }): string {
  return !opening.open && opening.from ? fill(COPY.handoverFrom, { time: opening.from }) : COPY.handover;
}

/** A tappable button: its label and the payload that comes back (D7). */
export interface AutoButton {
  payload: string;
  title: string;
}

export const questionButtonOf = (id: QuestionId): AutoButton => ({ payload: questionButton(id), title: COPY.questions[id] });

/** The greeting's buttons (R3): every question it can answer, then "Talk to the shop", which is always there (R6). */
export function greetingButtons(offered: ReadonlyArray<{ id: QuestionId }>): AutoButton[] {
  return [...offered.map(({ id }) => questionButtonOf(id)), { payload: TALK_BUTTON, title: COPY.talkToShop }];
}

/** The profile's starter questions (R8): those picked that can be answered now, in the shop's order; none while replies are off. */
export function starterButtons(input: { enabled: boolean; picked: readonly QuestionId[]; offered: ReadonlyArray<{ id: QuestionId }> }): AutoButton[] {
  if (!input.enabled) return [];
  const offered = new Set(input.offered.map((q) => q.id));
  return input.picked.filter((id) => offered.has(id)).map(questionButtonOf);
}

/** Where each question's answer is drawn from (D4, Q8). */
export function sourceOf(id: QuestionId): AnswerSource {
  switch (id) {
    case QUESTION.RETURNS:
      return ANSWER_SOURCE.RETURN_POLICY;
    case QUESTION.WHERE:
      return ANSWER_SOURCE.ADDRESS;
    case QUESTION.HOW_TO_ORDER:
      return ANSWER_SOURCE.STORE;
    default:
      return ANSWER_SOURCE.OWN_WORDS;
  }
}

/** The shop's week in one line, days with the same hours run together: "Mon–Sat 10 am–9 pm"; null when no day has hours. */
export function hoursLine(hours: ShopHours): string | null {
  const runs: Array<{ from: number; to: number; span: string }> = [];
  WEEKDAYS.forEach((day, i) => {
    const today = hours[day];
    if (!today) return;
    const span = `${clock(today.open)}–${clock(today.close)}`;
    const last = runs.at(-1);
    if (last && last.to === i - 1 && last.span === span) last.to = i;
    else runs.push({ from: i, to: i, span });
  });
  if (runs.length === 0) return null;
  const days = (run: { from: number; to: number }) =>
    run.from === run.to ? COPY.daysShort[WEEKDAYS[run.from]] : `${COPY.daysShort[WEEKDAYS[run.from]]}–${COPY.daysShort[WEEKDAYS[run.to]]}`;
  return runs.map((run) => `${days(run)} ${run.span}`).join(", ");
}

/** The away line as the tab shows it: the first opening of the week stands for "when the shop opens next". */
export function awayPreview(hours: ShopHours): string | null {
  const first = WEEKDAYS.map((day) => hours[day]).find((day) => day !== null);
  return first ? fill(COPY.away, { time: clock(first.open) }) : null;
}
