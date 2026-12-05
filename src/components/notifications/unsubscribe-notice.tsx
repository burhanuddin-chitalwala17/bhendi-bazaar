import Image from "next/image";

import { PageHeader, PageShell } from "@/components/shared/page-shell";
import { Button } from "@/components/ui/button";
import type { UnsubscribeView } from "@server/notifications/unsubscribe.service";
import { NOTIFICATIONS_COPY } from "@server/notifications/notifications-copy";

const COPY = NOTIFICATIONS_COPY.unsubscribe;

/** One centred column, the shop's name and logo on top (hub-marketing ux.md). Undo is a plain form: no client code. */
export function UnsubscribeNotice({ shop, lines, undoToken }: { shop: UnsubscribeView | null; lines: string[]; undoToken?: string }) {
  return (
    <PageShell width="narrow">
      <div className="flex flex-col items-center gap-4 text-center">
        {shop?.logoUrl && (
          <div className="relative size-16 overflow-hidden rounded-card bg-muted">
            <Image src={shop.logoUrl} alt={COPY.logoAlt(shop.shopName)} fill sizes="64px" className="object-cover" />
          </div>
        )}
        <PageHeader title={shop?.shopName ?? COPY.title} />
        <section className="w-full space-y-2 rounded-card border bg-card p-4 text-body md:p-6">
          {lines.map((line, i) => (
            <p key={line} className={i === 0 ? undefined : "text-small text-muted-foreground"}>
              {line}
            </p>
          ))}
          {undoToken && (
            <form method="post" action={`/api/unsubscribe-undo/${encodeURIComponent(undoToken)}`}>
              <Button type="submit" variant="outline">
                {COPY.undo}
              </Button>
            </form>
          )}
        </section>
      </div>
    </PageShell>
  );
}
