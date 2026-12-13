"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { AUTOMATIONS_COPY } from "@server/automations/automations-copy";
import { PUBLIC_REPLY_MAX } from "@server/automations/automations.types";
import { COMMENT_RULES_COPY as COPY } from "./comment-rules-copy";
import type { useCommentRule } from "./useCommentRule";

type Rule = ReturnType<typeof useCommentRule>;

/**
 * A rule's keyword, its DM as the buyer will see it with Edit message, and the optional public reply (ux "Composer
 * panel"; R1, R4). Shared by the composer panel, the post's section and the shop-wide rule.
 */
export function CommentRuleFields({ rule, productNames }: { rule: Rule; productNames: readonly string[] }) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const { settings, errors, change } = rule;
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <Label htmlFor={`${id}-keyword`}>{COPY.keyword}</Label>
        <Input
          id={`${id}-keyword`}
          value={settings.keyword}
          onChange={(event) => change({ keyword: event.target.value })}
          maxLength={40}
          autoCapitalize="characters"
          aria-invalid={errors.keyword ? true : undefined}
          aria-describedby={`${id}-keyword-help`}
        />
        <p id={`${id}-keyword-help`} className={errors.keyword ? "text-small text-destructive" : "text-small text-muted-foreground"}>
          {errors.keyword ?? COPY.keywordHelp}
        </p>
      </div>

      <div className="space-y-2">
        <p className="text-label uppercase text-muted-foreground">{COPY.preview}</p>
        <div className="mr-10 space-y-2 rounded-card bg-muted px-3 py-2">
          <p className="whitespace-pre-wrap break-words text-body">{settings.messageTemplate}</p>
          {productNames.map((name) => (
            <div key={name} className="space-y-2 rounded-card border border-border bg-card p-2">
              <p className="text-small font-semibold">{name}</p>
              <div className="flex flex-wrap gap-2 text-small text-primary">
                <span>{COPY.buyNow}</span>
                <span>{COPY.seeDetails}</span>
              </div>
            </div>
          ))}
        </div>
        {editing ? (
          <div className="space-y-1">
            <Label htmlFor={`${id}-message`}>{COPY.message}</Label>
            <Textarea
              id={`${id}-message`}
              value={settings.messageTemplate}
              onChange={(event) => change({ messageTemplate: event.target.value })}
              rows={4}
              aria-invalid={errors.messageTemplate ? true : undefined}
              aria-describedby={`${id}-message-help`}
            />
            <p id={`${id}-message-help`} className={errors.messageTemplate ? "text-small text-destructive" : "text-caption tabular-nums text-muted-foreground"}>
              {errors.messageTemplate ?? COPY.counter(settings.messageTemplate.length)}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => setEditing(false)}>
              {COPY.doneEditing}
            </Button>
          </div>
        ) : (
          <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
            {COPY.editMessage}
          </Button>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor={`${id}-public`}>{COPY.alsoReply}</Label>
          <Switch id={`${id}-public`} checked={settings.publicReply} onCheckedChange={(on) => change({ publicReply: on })} />
        </div>
        {settings.publicReply && (
          <div className="space-y-1">
            <Label htmlFor={`${id}-public-text`} className="sr-only">
              {COPY.publicReplyLabel}
            </Label>
            <Input
              id={`${id}-public-text`}
              value={settings.publicReplyText ?? AUTOMATIONS_COPY.publicReply}
              onChange={(event) => change({ publicReplyText: event.target.value })}
              maxLength={PUBLIC_REPLY_MAX}
              aria-invalid={errors.publicReplyText ? true : undefined}
              aria-describedby={errors.publicReplyText ? `${id}-public-help` : undefined}
            />
            {errors.publicReplyText && (
              <p id={`${id}-public-help`} className="text-small text-destructive">
                {errors.publicReplyText}
              </p>
            )}
          </div>
        )}
      </div>

      {rule.failed ? (
        <p className="flex items-center gap-2 text-small text-destructive" role="alert">
          {COPY.saveFailed}
          <Button type="button" variant="link" size="sm" onClick={() => void rule.retry()}>
            {COPY.tryAgain}
          </Button>
        </p>
      ) : (
        rule.saving && <p className="text-small text-muted-foreground">{COPY.saving}</p>
      )}
    </div>
  );
}
