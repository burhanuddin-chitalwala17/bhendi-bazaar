import Link from "next/link";

import { Card, CardContent } from "@/components/ui/card";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { StatusBadge, type StatusTone } from "@/components/shared/badges/StatusBadge";
import { SOCIAL_PLATFORM_LABELS } from "@server/channels/channel-connection.types";
import type { AdminSocialOverview, SocialPlatformOverview } from "@server/analytics/social.types";
import { ROUTES } from "@server/shared/routes";
import { ADMIN_SOCIAL_COPY as COPY } from "./social-copy";

/** Meta's onboarding limit turns amber at nine in ten (ux Limit near). */
const LIMIT_NEAR = 0.9;

function Figure({ label, value, tone }: { label: string; value: string; tone: StatusTone }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-small text-muted-foreground">{label}</dt>
      <dd>
        <StatusBadge tone={tone}>{value}</StatusBadge>
      </dd>
    </div>
  );
}

function PlatformCard({ row }: { row: SocialPlatformOverview }) {
  const { count, shops } = row.needingAttention;
  return (
    <Card>
      <CardContent className="space-y-3 py-4">
        <p className="font-medium">{SOCIAL_PLATFORM_LABELS[row.platform]}</p>
        <dl className="space-y-2">
          <Figure label={COPY.connected} value={String(row.connected)} tone="neutral" />
          <Figure label={COPY.needingAttention} value={String(count)} tone={count > 0 ? "warning" : "success"} />
          {row.onboarding && (
            <Figure
              label={COPY.onboarding}
              value={COPY.onboardingUsed(row.onboarding.used, row.onboarding.limit)}
              tone={row.onboarding.used >= row.onboarding.limit * LIMIT_NEAR ? "warning" : "neutral"}
            />
          )}
          <Figure label={COPY.eventsFailing} value={COPY.lastDay(row.eventsFailing)} tone={row.eventsFailing > 0 ? "destructive" : "neutral"} />
          {row.sendsFailing !== null && (
            <Figure label={COPY.sendsFailing} value={COPY.lastDay(row.sendsFailing)} tone={row.sendsFailing > 0 ? "destructive" : "neutral"} />
          )}
        </dl>
        {shops.length > 0 && (
          <ul className="space-y-1 border-t border-border pt-3 text-small">
            {shops.map((shop) => (
              <li key={shop.orgId}>
                <Link href={ROUTES.admin.org(shop.orgId)} prefetch={false} className="inline-flex min-h-10 items-center text-primary underline-offset-4 hover:underline">
                  {shop.name}
                </Link>
              </li>
            ))}
            {count > shops.length && <li className="text-muted-foreground">{COPY.more(count - shops.length)}</li>}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** The admin channels page's Social section (social-home R5, ux Admin overview). */
export function AdminSocialOverviewSection({ overview }: { overview: AdminSocialOverview }) {
  const empty = overview.platforms.every((p) => p.connected === 0 && p.needingAttention.count === 0);
  return (
    <section className="space-y-3">
      <SectionHeader title={COPY.title} />
      {empty ? (
        <p className="text-small text-muted-foreground">{COPY.empty}</p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {overview.platforms.map((row) => (
            <PlatformCard key={row.platform} row={row} />
          ))}
        </div>
      )}
    </section>
  );
}
