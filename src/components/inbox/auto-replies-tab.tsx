"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { EmptyState } from "@/components/shared/states/EmptyState";
import {
  ANSWER_SOURCE,
  BOT_PAUSE_CHOICES,
  GREETING_LANGUAGE,
  GREETING_DELAY_CHOICES,
  GREETING_MAX,
  STARTER_QUESTIONS_MAX,
  WORDING_MAX,
  type AutoRepliesTabDTO,
  type AutoReplyQuestionView,
  type GreetingLanguage,
  type QuestionId,
} from "@server/automations/auto-replies.types";
import { ROUTES } from "@server/shared/routes";
import { AUTO_REPLIES_COPY as COPY } from "./auto-replies-copy";
import { AutoReplyBubble } from "./auto-reply-bubble";
import { TryItSheet } from "./try-it-sheet";
import { ShopWideRuleSection, type ShopWidePicker } from "@/components/automations/shop-wide-rule-section";
import type { ShopWideRuleDTO } from "@server/automations/automations.types";
import { useAutoReplies } from "./useAutoReplies";

type Replies = ReturnType<typeof useAutoReplies>;

/** A save that failed beside its own field (ux: Retryable error). */
function SaveFailed({ replies, field }: { replies: Replies; field: string }) {
  if (replies.failedField !== field) return null;
  return (
    <p
      className="flex items-center gap-2 text-small text-destructive"
      role="alert"
    >
      {COPY.saveFailed}
      <Button
        type="button"
        variant="link"
        size="sm"
        onClick={() => void replies.retry()}
      >
        {COPY.tryAgain}
      </Button>
    </p>
  );
}

function Chips<T extends number>({
  label,
  choices,
  words,
  value,
  onPick,
  pending,
}: {
  label: string;
  choices: readonly T[];
  words: Record<number, string>;
  value: number;
  onPick: (choice: T) => void;
  pending: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
      {choices.map((choice) => (
        <Button
          key={choice}
          type="button"
          size="sm"
          role="radio"
          aria-checked={value === choice}
          variant={value === choice ? "secondary" : "outline"}
          pending={pending && value !== choice}
          onClick={() => value !== choice && onPick(choice)}
        >
          {words[choice]}
        </Button>
      ))}
    </div>
  );
}

function Greeting({ replies }: { replies: Replies }) {
  const { settings, greetingDelaySeconds } = replies.tab;
  const [language, setLanguage] = useState<GreetingLanguage>(
    GREETING_LANGUAGE.EN,
  );
  const [draft, setDraft] = useState(settings.greeting);
  const field = `greeting-${language}`;
  const tooLong = draft[language].length > GREETING_MAX;
  const commit = () => {
    const text = draft[language].trim();
    if (!text || tooLong || text === settings.greeting[language]) return;
    void replies.save(
      field,
      language === GREETING_LANGUAGE.EN
        ? { greetingEn: text }
        : { greetingHi: text },
    );
  };
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <SectionHeader title={COPY.greeting} />
        <Switch
          checked={settings.greetingOn}
          aria-label={COPY.greeting}
          onCheckedChange={(on) =>
            void replies.save("greeting-on", {
              parts: { greeting: { enabled: on } },
            })
          }
        />
      </div>
      <div className="flex gap-2" role="tablist">
        {[GREETING_LANGUAGE.EN, GREETING_LANGUAGE.HI].map((key) => (
          <Button
            key={key}
            type="button"
            size="sm"
            role="tab"
            aria-selected={language === key}
            variant={language === key ? "secondary" : "ghost"}
            onClick={() => setLanguage(key)}
          >
            {key === GREETING_LANGUAGE.EN ? COPY.english : COPY.hindi}
          </Button>
        ))}
      </div>
      <Textarea
        value={draft[language]}
        aria-label={COPY.greeting}
        aria-invalid={tooLong}
        rows={3}
        onChange={(event) =>
          setDraft({ ...draft, [language]: event.target.value })
        }
        onBlur={commit}
      />
      {tooLong && (
        <p className="text-small text-destructive">
          {COPY.greetingTooLong(GREETING_MAX)}
        </p>
      )}
      <SaveFailed replies={replies} field={field} />
      <Chips
        label={COPY.greeting}
        choices={GREETING_DELAY_CHOICES}
        words={COPY.wait}
        value={greetingDelaySeconds}
        pending={replies.pending === "wait"}
        onPick={(greetingDelaySeconds) =>
          void replies.saveTiming("wait", { greetingDelaySeconds })
        }
      />
      <p className="text-small text-muted-foreground">{COPY.waitLine}</p>
      <SaveFailed replies={replies} field="wait" />
    </section>
  );
}

function Question({
  orgId,
  replies,
  question,
}: {
  orgId: string;
  replies: Replies;
  question: AutoReplyQuestionView;
}) {
  const [editing, setEditing] = useState(false);
  const [wording, setWording] = useState(question.wording ?? "");
  const [keywords, setKeywords] = useState(question.keywords.join(", "));
  const field = `question-${question.id}`;
  const part = (change: {
    enabled?: boolean;
    wording?: string;
    keywords?: string[];
  }) => {
    // A question's part is replaced whole, so the rest of it travels with each change.
    const current = {
      enabled: question.enabled,
      keywords: [...question.keywords],
      ...(question.wording ? { wording: question.wording } : {}),
    };
    const next = { ...current, ...change };
    if (change.wording === "") delete next.wording;
    void replies.save(field, {
      parts: {
        questions: { [question.id]: next } as Partial<
          Record<QuestionId, typeof next>
        >,
      },
    });
  };
  const save = () => {
    const words = keywords
      .split(",")
      .map((word) => word.trim())
      .filter(Boolean);
    part({ wording: wording.trim(), keywords: words });
    setEditing(false);
  };
  const addHref =
    question.source === ANSWER_SOURCE.OWN_WORDS
      ? null
      : ROUTES.org.shopDetails(orgId);
  return (
    <li className="space-y-2 border-b py-3 last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-body font-medium">{COPY.questions[question.id]}</p>
          {question.answer ? (
            <p className="text-small text-muted-foreground">
              {COPY.from[question.source]}
            </p>
          ) : (
            <p className="flex flex-wrap items-center gap-2 text-small text-muted-foreground">
              {COPY.add[question.source]}
              {addHref ? (
                <Button asChild variant="link" size="sm">
                  <Link href={addHref} prefetch={false}>
                    {COPY.addAction}
                  </Link>
                </Button>
              ) : null}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setEditing(!editing)}
            aria-expanded={editing}
          >
            {COPY.edit}
          </Button>
          <Switch
            checked={question.enabled}
            aria-label={COPY.questions[question.id]}
            onCheckedChange={(on) => part({ enabled: on })}
          />
        </div>
      </div>
      {question.answer && !editing && (
        <AutoReplyBubble text={question.answer} buttons={[]} />
      )}
      {editing && (
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor={`${field}-answer`}>{COPY.answerLabel}</Label>
            <Textarea
              id={`${field}-answer`}
              value={wording}
              rows={3}
              maxLength={WORDING_MAX}
              placeholder={question.answer ?? ""}
              onChange={(event) => setWording(event.target.value)}
            />
            <p className="text-small text-muted-foreground">
              {COPY.answerHint}
            </p>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${field}-words`}>{COPY.keywordsLabel}</Label>
            <Textarea
              id={`${field}-words`}
              value={keywords}
              rows={2}
              onChange={(event) => setKeywords(event.target.value)}
            />
            <p className="text-small text-muted-foreground">
              {COPY.keywordsHint}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            pending={replies.pending === field}
            onClick={save}
          >
            {COPY.done}
          </Button>
        </div>
      )}
      <SaveFailed replies={replies} field={field} />
    </li>
  );
}

function StarterQuestions({ replies }: { replies: Replies }) {
  const { settings, questions } = replies.tab;
  const shown = questions.filter((q) => q.enabled && q.answer);
  // A pick that can no longer be answered is not shown, so it neither counts against the four nor survives the next save.
  const picked = settings.starterQuestions.filter((id) =>
    shown.some((q) => q.id === id),
  );
  const toggle = (id: QuestionId, on: boolean) =>
    void replies.save("starters", {
      starterQuestions: on ? [...picked, id] : picked.filter((q) => q !== id),
    });
  return (
    <section className="space-y-3">
      <SectionHeader title={COPY.startersTitle} />
      <p className="text-small text-muted-foreground">{COPY.startersLine}</p>
      <ul className="space-y-2">
        {shown.map((q) => {
          const on = picked.includes(q.id);
          return (
            <li key={q.id}>
              <Checkbox
                label={COPY.questions[q.id]}
                checked={on}
                disabled={!on && picked.length >= STARTER_QUESTIONS_MAX}
                onChange={(event) => toggle(q.id, event.target.checked)}
              />
            </li>
          );
        })}
      </ul>
      <SaveFailed replies={replies} field="starters" />
    </section>
  );
}

/** The Auto-replies tab (ux.md): one switch, a live preview, and each part inside with its own switch. */
export function AutoRepliesTab({
  orgId,
  initial,
  shopWide = null,
  shopWidePicker = null,
}: {
  orgId: string;
  initial: AutoRepliesTabDTO;
  /** Comment-to-DM's rule for any post (comment-automations R2); null when its read failed. */
  shopWide?: ShopWideRuleDTO | null;
  /** Its products picker (comment-automations Q24). */
  shopWidePicker?: ShopWidePicker | null;
}) {
  const replies = useAutoReplies(orgId, initial);
  const { tab } = replies;
  const { settings } = tab;
  const anyConnected = tab.connected.instagram || tab.connected.whatsapp;

  return (
    <div className="space-y-6">
      {!anyConnected && (
        <EmptyState
          title={COPY.title}
          description={COPY.notConnected}
          action={{ label: COPY.connect, href: ROUTES.org.channels(orgId) }}
        />
      )}
      {replies.stale && (
        <p className="text-small text-muted-foreground" role="status">
          {COPY.stale}
        </p>
      )}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2">
        <section className="space-y-3 lg:order-2">
          <SectionHeader title={COPY.preview} />
          <AutoReplyBubble
            text={tab.preview.text}
            buttons={tab.preview.buttons}
          />
          {tab.awayLine && <AutoReplyBubble text={tab.awayLine} buttons={[]} />}
          <TryItSheet orgId={orgId} />
        </section>

        <div className="space-y-6 lg:order-1">
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="auto-replies-on" className="text-title">
                {COPY.title}
              </Label>
              <Switch
                id="auto-replies-on"
                checked={settings.enabled}
                onCheckedChange={(on) => void replies.setEnabled(on)}
              />
            </div>
            {settings.enabled ? (
              <p className="text-small text-muted-foreground">
                {COPY.week(tab.week.answered, tab.week.handedOver)}
              </p>
            ) : (
              <>
                <p className="text-small text-muted-foreground">
                  {COPY.firstUse}
                </p>
                <Button
                  type="button"
                  size="lg"
                  pending={replies.pending === "enabled"}
                  onClick={() => void replies.setEnabled(true)}
                >
                  {replies.pending === "enabled" ? COPY.turningOn : COPY.turnOn}
                </Button>
              </>
            )}
            <SaveFailed replies={replies} field="enabled" />
          </section>

          <Greeting key={`greeting-${settings.version}`} replies={replies} />

          <section className="space-y-1">
            <div className="flex items-center justify-between gap-3">
              <SectionHeader title={COPY.productsTitle} />
              <Switch
                checked={settings.productsOn}
                aria-label={COPY.productsTitle}
                onCheckedChange={(on) => void replies.save("products-on", { parts: { products: { enabled: on } } })}
              />
            </div>
            <p className="text-small text-muted-foreground">{COPY.productsLine}</p>
            <SaveFailed replies={replies} field="products-on" />
          </section>

          <section className="space-y-1">
            <SectionHeader title={COPY.questionsTitle} />
            <ul>
              {tab.questions.map((question) => (
                <Question
                  key={`${question.id}-${settings.version}`}
                  orgId={orgId}
                  replies={replies}
                  question={question}
                />
              ))}
            </ul>
          </section>

          <section className="space-y-2">
            <SectionHeader title={COPY.hoursTitle} />
            <p className="flex flex-wrap items-center gap-2 text-small">
              {tab.hoursLine ? COPY.hours(tab.hoursLine) : COPY.noHours}
              <Button asChild variant="link" size="sm">
                <Link href={ROUTES.org.messaging(orgId, { hours: true })} prefetch={false}>
                  {COPY.editHours}
                </Link>
              </Button>
            </p>
          </section>

          <section className="space-y-3">
            <SectionHeader title={COPY.pauseTitle} />
            <Chips
              label={COPY.pauseTitle}
              choices={BOT_PAUSE_CHOICES}
              words={COPY.pause}
              value={tab.botPauseHours}
              pending={replies.pending === "pause"}
              onPick={(botPauseHours) =>
                void replies.saveTiming("pause", { botPauseHours })
              }
            />
            <p className="text-small text-muted-foreground">{COPY.pauseLine}</p>
            <SaveFailed replies={replies} field="pause" />
          </section>

          {tab.connected.instagram && <StarterQuestions replies={replies} />}
          {tab.connected.instagram && shopWide && shopWidePicker && (
            <ShopWideRuleSection orgId={orgId} initial={shopWide} picker={shopWidePicker} />
          )}
        </div>
      </div>
    </div>
  );
}
