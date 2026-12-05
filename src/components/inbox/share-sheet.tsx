"use client";

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { HANDOFF_WIDE, HandoffSheet } from "@/components/shared/overlays/handoff-sheet";
import { ROUTES } from "@server/shared/routes";
import type { ShareableRequestDTO } from "@server/inbox/inbox-privacy.types";
import { SHARE_COPY } from "./inbox-copy";
import type { useSupportShare } from "./useSupportShare";

/** Share one chat with support for one request, 48 hours (ux journey 9; R14, Q21). */
export function ShareSheet({
  orgId,
  requests,
  sharing,
}: {
  orgId: string;
  requests: readonly ShareableRequestDTO[];
  sharing: ReturnType<typeof useSupportShare>;
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(requests[0]?.id ?? null);

  const share = async () => {
    if (!picked) return;
    await sharing.start.mutate(picked).then(() => setOpen(false), () => undefined);
  };

  return (
    <HandoffSheet
      open={open}
      onOpenChange={setOpen}
      wide={HANDOFF_WIDE.SIDE}
      title={SHARE_COPY.title}
      description={SHARE_COPY.description}
      closeLabel={SHARE_COPY.close}
      trigger={
        <Button variant="ghost" shape="icon" size="lg" aria-label={SHARE_COPY.action}>
          <Icon name="more" size="md" />
        </Button>
      }
    >
      {requests.length === 0 ? (
        <div className="flex flex-col gap-3">
          <p className="text-small text-muted-foreground">{SHARE_COPY.noRequests}</p>
          <Button asChild variant="outline" className="self-start">
            <Link href={ROUTES.org.requests(orgId)} prefetch={false}>{SHARE_COPY.toRequests}</Link>
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-small font-medium">{SHARE_COPY.pick}</p>
          <ul className="flex flex-col gap-2" role="radiogroup" aria-label={SHARE_COPY.pick}>
            {requests.map((request) => (
              <li key={request.id}>
                <Button
                  type="button"
                  role="radio"
                  aria-checked={picked === request.id}
                  variant={picked === request.id ? "secondary" : "outline"}
                  className="h-auto w-full justify-start whitespace-normal py-3 text-left"
                  onClick={() => setPicked(request.id)}
                >
                  {request.title}
                </Button>
              </li>
            ))}
          </ul>
          <Button size="lg" pending={sharing.start.isLoading} onClick={() => void share()}>
            {SHARE_COPY.share}
          </Button>
        </div>
      )}
    </HandoffSheet>
  );
}
