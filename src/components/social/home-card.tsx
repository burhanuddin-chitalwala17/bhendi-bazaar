import Link from "next/link";
import type { ReactNode } from "react";

import { StatusBadge } from "@/components/shared/badges/StatusBadge";
import { LockedAction } from "@/components/subscriptions/locked-action";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { ROUTES } from "@server/shared/routes";
import { SOCIAL_HOME_COPY } from "./social-copy";
import type { HomeLine, SocialHomeView } from "./social-home-view";

function Shell({ badge, aside, children }: { badge?: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby="social-selling" className="space-y-3 rounded-card border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="social-selling" className="font-heading text-title font-semibold">{SOCIAL_HOME_COPY.title}</h2>
        {badge}
        {aside && <span className="text-small text-muted-foreground">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

function Pitch({ title, body, action }: { title: string; body: string; action: ReactNode }) {
  return (
    <div className="space-y-3">
      <div>
        <p className="font-medium text-foreground">{title}</p>
        <p className="text-small text-muted-foreground">{body}</p>
      </div>
      {action}
    </div>
  );
}

function Line({ line }: { line: HomeLine }) {
  return (
    <li>
      <Link
        prefetch={false}
        href={line.href}
        className="flex min-h-10 items-center gap-2 py-1 text-small transition-colors duration-fast ease-standard hover:bg-muted/60"
      >
        <span className={cn("min-w-0 flex-1", line.urgent ? "font-medium text-warning" : "text-foreground")}>{line.text}</span>
        <Icon name="next" size="sm" tone="muted" />
      </Link>
    </li>
  );
}

/**
 * Home's Social selling card (social-home ux.md "State matrix — Home card"). Server-rendered; only the
 * locked Connect is a client leaf. Full width on a phone, half from `lg:` (the page places it).
 */
export function SocialHomeCard({ orgId, locked, view }: { orgId: string; locked: boolean; view: SocialHomeView }) {
  const connect = (
    <Button asChild size="sm">
      <Link prefetch={false} href={ROUTES.org.channels(orgId)}>{SOCIAL_HOME_COPY.firstUse.action}</Link>
    </Button>
  );
  if (locked) {
    return (
      <Shell>
        <Pitch
          title={SOCIAL_HOME_COPY.locked.title}
          body={SOCIAL_HOME_COPY.locked.body}
          action={<LockedAction feature={FEATURE.SOCIAL_SELLING} label={SOCIAL_HOME_COPY.locked.action} size="sm">{connect}</LockedAction>}
        />
      </Shell>
    );
  }
  if (view.kind === "hidden") return null;
  if (view.kind === "first-use") {
    return (
      <Shell>
        <Pitch title={SOCIAL_HOME_COPY.firstUse.title} body={SOCIAL_HOME_COPY.firstUse.body} action={connect} />
      </Shell>
    );
  }
  const { problems, needsYou, next, figures, allGood } = view;
  return (
    <Shell
      badge={problems.length > 0 ? <StatusBadge tone="warning">{SOCIAL_HOME_COPY.needsYouBadge}</StatusBadge> : undefined}
      aside={next ? SOCIAL_HOME_COPY.steps(next.done, next.of) : undefined}
    >
      {problems.map((p) => (
        <div key={p.platform} className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 flex-1 text-small font-medium text-destructive">{p.text}</p>
          <Button asChild size="sm">
            <Link prefetch={false} href={p.href}>{p.action}</Link>
          </Button>
        </div>
      ))}
      {needsYou.length > 0 && <ul>{needsYou.map((line) => <Line key={line.key} line={line} />)}</ul>}
      {next && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 flex-1 text-small font-medium text-foreground">{next.text}</p>
          <Button asChild size="sm" variant={problems.length > 0 ? "outline" : "default"}>
            <Link prefetch={false} href={next.href}>{next.action}</Link>
          </Button>
        </div>
      )}
      {allGood && (
        <p className="flex items-center gap-2 text-small font-medium text-foreground">
          <Icon name="success" size="md" tone="success" />
          {SOCIAL_HOME_COPY.allGood}
        </p>
      )}
      {figures.length > 0 && (
        <ul className="divide-y divide-border">
          {figures.map((line) => <Line key={line.key} line={line} />)}
        </ul>
      )}
    </Shell>
  );
}

/** ux Loading: the card's skeleton, two lines. */
export function SocialHomeCardSkeleton() {
  return (
    <div role="status" aria-label={SOCIAL_HOME_COPY.loading} className="space-y-3 rounded-card border border-border bg-card p-4">
      <Skeleton className="h-5 w-1/3" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
    </div>
  );
}
