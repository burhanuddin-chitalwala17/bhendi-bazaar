"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api-error";
import { commentRuleSaveSchema } from "@/lib/validation/schemas/comment-rule.schema";
import { AUTOMATIONS_COPY } from "@server/automations/automations-copy";
import { DEFAULT_KEYWORD, type CommentRuleDTO, type CommentRuleSaveInput } from "@server/automations/automations.types";
import { commentRulesApiClient } from "./commentRulesApiClient";

export type ComposerCommentRule = CommentRuleDTO | null;

export type RuleSettings = Omit<CommentRuleSaveInput, "version">;
export type RuleField = keyof RuleSettings;

const AUTOSAVE_MS = 800;

const settingsOf = (rule: CommentRuleDTO): RuleSettings => ({
  keyword: rule.keyword,
  messageTemplate: rule.messageTemplate,
  publicReply: rule.publicReply,
  publicReplyText: rule.publicReplyText,
  paused: rule.paused,
});

/**
 * A comment-to-DM rule's settings and their autosave (comment-automations R1, R2; decisions Q21). Until the shop
 * changes something, a rule not made yet follows `start` (the products' words); after, its own edits stand. Saves run
 * one at a time, each at the last version answered; a 409 calls `onStale`.
 */
export function useCommentRule(
  initial: CommentRuleDTO | null,
  start: RuleSettings,
  persist: (input: CommentRuleSaveInput) => Promise<{ rule: CommentRuleDTO }>,
  onStale: () => void,
) {
  const [rule, setRule] = useState(initial);
  const [edited, setEdited] = useState<RuleSettings | null>(initial ? settingsOf(initial) : null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  // Words the shop never rewrote follow `start`, so a default DM keeps naming the post's products (decisions Q21).
  const [seenStart, setSeenStart] = useState(start.messageTemplate);
  if (seenStart !== start.messageTemplate) {
    setSeenStart(start.messageTemplate);
    if (edited && edited.messageTemplate === seenStart) setEdited({ ...edited, messageTemplate: start.messageTemplate });
  }
  // A page re-read after a 409 (or another save) hands a newer rule: it replaces what is held, as "Here it is as it is now".
  if (initial && (!rule || initial.version > rule.version)) {
    setRule(initial);
    setEdited(settingsOf(initial));
  }
  const settings = edited ?? start;
  const latest = useRef({ rule, settings, persist, onStale });
  latest.current = { rule, settings, persist, onStale };
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const dirty = useRef(false);

  const parsed = commentRuleSaveSchema.safeParse({ ...settings, version: rule?.version ?? null });
  const errors: Partial<Record<RuleField, string>> = {};
  if (!parsed.success) for (const issue of parsed.error.issues) errors[issue.path[0] as RuleField] ??= issue.message;
  const valid = parsed.success;
  const validRef = useRef(valid);
  validRef.current = valid;

  /** Saves what is pending; true when nothing is left unsaved (an invalid or failed edit is false). */
  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (dirty.current && validRef.current) {
      dirty.current = false;
      queue.current = queue.current.then(async () => {
        const { settings: now, rule: saved, persist: send } = latest.current;
        setSaving(true);
        try {
          const { rule: next } = await send({ ...now, version: saved?.version ?? null });
          latest.current.rule = next;
          setRule(next);
          setFailed(false);
        } catch (error) {
          if (error instanceof ApiError && error.status === 409) latest.current.onStale();
          else {
            dirty.current = true;
            setFailed(true);
          }
        } finally {
          setSaving(false);
        }
      });
    }
    await queue.current;
    return !dirty.current;
  }, []);

  const change = useCallback(
    (patch: Partial<RuleSettings>) => {
      setEdited((current) => ({ ...(current ?? latest.current.settings), ...patch }));
      dirty.current = true;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), AUTOSAVE_MS);
    },
    [flush],
  );

  /** Saves what is shown again once a rule exists, e.g. after the post's products changed. */
  const touch = useCallback(() => {
    if (!latest.current.rule) return;
    change({});
  }, [change]);

  useEffect(() => () => void flush(), [flush]);

  return { rule, settings, errors, valid, saving, failed, change, touch, flush, retry: flush };
}

/**
 * The composer's rule (R1, Q12): before any exists it starts on, keyword SHOP, with the products' words; a save goes
 * against the post, so the draft is flushed first and the server reads the products it now names (decisions Q21).
 */
export function useComposerCommentRule(
  orgId: string,
  initial: CommentRuleDTO | null,
  productNames: readonly string[],
  flushDraft: () => Promise<{ id: string } | null>,
  onStale: () => void,
) {
  return useCommentRule(
    initial,
    { keyword: DEFAULT_KEYWORD, messageTemplate: AUTOMATIONS_COPY.defaultDm(productNames), publicReply: false, publicReplyText: null, paused: false },
    async (input) => {
      const post = await flushDraft();
      if (!post) throw new Error("The draft is not saved yet");
      return await commentRulesApiClient.savePost(orgId, post.id, input);
    },
    onStale,
  );
}
