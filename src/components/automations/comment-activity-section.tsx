"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { StatusBadge } from "@/components/shared/badges/StatusBadge";
import { useMutation } from "@/hooks/core/useMutation";
import { ApiError } from "@/lib/api-error";
import { COMMENT_MATCH_OUTCOME, type CommentActivityDTO, type CommentMatchDTO, type CommentRuleDTO } from "@server/automations/automations.types";
import { MESSAGE_STATE } from "@server/inbox/inbox.types";
import { ROUTES } from "@server/shared/routes";
import { CommentRuleFields } from "./comment-rule-fields";
import { COMMENT_RULES_COPY as COPY } from "./comment-rules-copy";
import { commentRulesApiClient } from "./commentRulesApiClient";
import { useCommentRule } from "./useCommentRule";

/** How many matches show before "See all" (ux "Many items"); the read carries 50. */
export const ACTIVITY_SHOWN = 20;

/**
 * A post's Comment-to-DM section (ux "Post activity"; R9, Q11): the counts, Paused with Resume, the burst still being
 * answered, the recent matches each opening its conversation, and the rule's words editable from the post (Q1).
 */
export function CommentActivitySection({ orgId, postId, activity, productNames }: { orgId: string; postId: string; activity: CommentActivityDTO; productNames: readonly string[] }) {
  const router = useRouter();
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState(false);
  const onStale = useCallback(() => {
    toast.error(COPY.stale);
    router.refresh();
  }, [router]);
  const rule = useCommentRule(activity.rule, activity.rule, (input) => commentRulesApiClient.savePost(orgId, postId, input), onStale);
  const current: CommentRuleDTO = rule.rule ?? activity.rule;
  const toggle = useMutation(
    (paused: boolean) => (paused ? commentRulesApiClient.pause(orgId, current.id, current.version) : commentRulesApiClient.resume(orgId, current.id, current.version)),
    {
      showToast: false,
      onSuccess: () => router.refresh(),
      onError: (error) => {
        if (error instanceof ApiError && error.status === 409) onStale();
        else toast.error(COPY.saveFailed);
      },
    },
  );
  const paused = current.paused;
  const shown = all ? activity.matches : activity.matches.slice(0, ACTIVITY_SHOWN);
  const nothingToSend = activity.matches.some((m) => m.outcome === COMMENT_MATCH_OUTCOME.NOTHING_TO_SEND);

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <SectionHeader title={COPY.title} as="h2" />
        {!paused && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" shape="icon" aria-label={COPY.more}>
                <Icon name="more" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => void toggle.mutate(true).catch(() => undefined)}>{COPY.pause}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {paused && (
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone="warning">{COPY.paused}</StatusBadge>
          <span className="text-small text-muted-foreground">{COPY.pausedLine}</span>
          <Button type="button" size="sm" pending={toggle.isLoading} onClick={() => void toggle.mutate(false).catch(() => undefined)}>
            {COPY.resume}
          </Button>
        </div>
      )}

      <p className="text-small">{COPY.counts(activity.sentToday, activity.sentTotal)}</p>
      {activity.answering > 0 && <p className="text-small text-muted-foreground" role="status">{COPY.answering(activity.answering)}</p>}

      {activity.matches.length === 0 ? (
        <p className="text-small text-muted-foreground">{COPY.empty}</p>
      ) : (
        <ul className="divide-y divide-border rounded-card border border-border bg-card">
          {shown.map((match) => (
            <li key={match.id} className="px-4 py-3">
              <MatchRow orgId={orgId} match={match} />
            </li>
          ))}
        </ul>
      )}
      {!all && activity.matches.length > ACTIVITY_SHOWN && (
        <Button type="button" variant="outline" size="sm" onClick={() => setAll(true)}>
          {COPY.seeAll}
        </Button>
      )}

      {editing || nothingToSend ? (
        <CommentRuleFields rule={rule} productNames={productNames} />
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
          {COPY.editMessage}
        </Button>
      )}
    </section>
  );
}

function MatchRow({ orgId, match }: { orgId: string; match: CommentMatchDTO }) {
  const who = match.personHandle ? `@${match.personHandle}` : (match.personName ?? COPY.someone);
  const outcome = match.outcome === COMMENT_MATCH_OUTCOME.SENT && match.dmState === MESSAGE_STATE.FAILED ? COPY.dmFailed : COPY.outcome[match.outcome];
  const line = [who, match.comment ? `‘${match.comment}’` : null, outcome].filter(Boolean).join(" · ");
  if (!match.conversationId) return <p className="text-small">{line}</p>;
  return (
    <Link href={ROUTES.org.inboxThread(orgId, match.conversationId)} prefetch={false} className="block text-small underline-offset-4 hover:underline">
      {line}
    </Link>
  );
}
