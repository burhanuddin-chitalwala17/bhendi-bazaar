import Link from "next/link";

import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/shared/badges/StatusBadge";
import { PlatformMark } from "@/components/ui/icons/platform-marks";
import { ROUTES } from "@server/shared/routes";
import type { ConversationRowDTO } from "@server/inbox/inbox-view.types";
import { INBOX_COPY } from "./inbox-copy";
import { initialsOf, personOf, previewOf, whenOf } from "./inbox-format";

/**
 * One conversation in the list (ux "The list row"): initials with the platform's mark, never a
 * profile photo (R13); name in bold while unread; one line of the last message; the time; a chip.
 */
export function ConversationRow({ orgId, row, active = false }: { orgId: string; row: ConversationRowDTO; active?: boolean }) {
  const person = personOf(row);
  return (
    <Link
      href={ROUTES.org.inboxThread(orgId, row.id)}
      prefetch={false}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-16 items-center gap-3 rounded-card px-2 py-2 transition-colors duration-fast ease-standard hover:bg-muted",
        active && "bg-muted",
      )}
    >
      <span className="relative shrink-0">
        <span aria-hidden className="flex size-11 items-center justify-center rounded-full bg-muted text-small font-semibold text-muted-foreground ring-2 ring-border">
          {initialsOf(person)}
        </span>
        <PlatformMark name={row.platform} size="sm" className="absolute -bottom-1 -right-1 size-5 p-0.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className={cn("min-w-0 flex-1 truncate text-body", row.unread ? "font-semibold text-foreground" : "text-foreground")}>{person}</span>
          <span className={cn("shrink-0 text-caption tabular-nums", row.unread ? "text-primary" : "text-muted-foreground")}>{whenOf(row.lastMessageAt)}</span>
        </span>
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-small text-muted-foreground">{previewOf(row)}</span>
          {row.needsYou ? (
            <StatusBadge tone="warning">{INBOX_COPY.chipNeedsYou}</StatusBadge>
          ) : row.autoAnswered ? (
            <StatusBadge tone="neutral">{INBOX_COPY.chipAuto}</StatusBadge>
          ) : null}
          {row.unread && <span className="size-2.5 shrink-0 rounded-full bg-primary" role="img" aria-label={INBOX_COPY.unreadDot} />}
        </span>
      </span>
    </Link>
  );
}
