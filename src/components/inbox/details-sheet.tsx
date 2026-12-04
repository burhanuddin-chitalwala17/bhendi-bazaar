"use client";

import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { StatusBadge } from "@/components/shared/badges/StatusBadge";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { HANDOFF_WIDE, HandoffSheet } from "@/components/shared/overlays/handoff-sheet";
import { chatConsentLine } from "@/components/audience/audience-copy";
import { orderChip } from "@/components/order/console/order-status";
import { formatDate } from "@/lib/format";
import { indiaDay } from "@server/shared/india-time";
import { ROUTES } from "@server/shared/routes";
import type { ConversationDetailsDTO, ConversationRowDTO } from "@server/inbox/inbox-view.types";
import { CONVERSATION_KIND } from "@server/inbox/inbox.types";
import { DETAILS_COPY, PLATFORM_NAME, THREAD_COPY } from "./inbox-copy";
import { personOf } from "./inbox-format";

/** Who the person is, where they wrote from, whether they agreed to offers, what the chat is about and what they bought (ux "Details panel"; R2, Q28, Q30, Q31). */
export function DetailsBody({ orgId, conversation, details }: { orgId: string; conversation: ConversationRowDTO; details: ConversationDetailsDTO }) {
  const rows: Array<[string, string | null]> = [
    [THREAD_COPY.person, personOf(conversation)],
    [THREAD_COPY.handle, conversation.personHandle ? `@${conversation.personHandle}` : null],
    [THREAD_COPY.phone, conversation.personPhone],
    [THREAD_COPY.platform, PLATFORM_NAME[conversation.platform]],
  ];
  return (
    <div className="flex flex-col gap-5">
      <dl className="flex flex-col gap-2 text-small">
        {rows.flatMap(([label, value]) =>
          value
            ? [
                <div key={label} className="flex gap-4">
                  <dt className="w-20 shrink-0 text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 break-words">{value}</dd>
                </div>,
              ]
            : [],
        )}
      </dl>
      {details.consent && (
        <p className="text-small text-muted-foreground">{chatConsentLine(details.consent.state, details.consent.since ? indiaDay(new Date(details.consent.since)) : null)}</p>
      )}
      {conversation.kind === CONVERSATION_KIND.COMMENT && <p className="text-small text-muted-foreground">{THREAD_COPY.comment}</p>}

      <section className="flex flex-col gap-2">
        <SectionHeader as="h3" title={DETAILS_COPY.products} />
        {details.products.length === 0 ? (
          <p className="text-small text-muted-foreground">{DETAILS_COPY.noProducts}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {details.products.map((product) => (
              <li key={product.id} className="flex items-center gap-2 text-small">
                <Link href={ROUTES.org.product(orgId, product.id)} prefetch={false} className="min-w-0 truncate text-primary underline">
                  {product.name}
                </Link>
                {product.archived && <StatusBadge tone="neutral">{DETAILS_COPY.archived}</StatusBadge>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <SectionHeader as="h3" title={DETAILS_COPY.orders} />
        {details.orders.length === 0 ? (
          <p className="text-small text-muted-foreground">{conversation.personPhone ? DETAILS_COPY.noOrders : DETAILS_COPY.noNumber}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {details.orders.map((order) => {
              const chip = orderChip(order.status);
              return (
                <li key={order.id} className="flex items-center justify-between gap-2 text-small">
                  <div className="flex flex-col">
                    <Link href={ROUTES.org.order(orgId, order.id)} prefetch={false} className="text-primary underline">
                      {DETAILS_COPY.order(order.code, formatDate(order.placedAt, { day: "numeric", month: "short" }))}
                    </Link>
                    {/* A forwarded link may be paid by someone else (checkout-links Q9): never claimed as this person's. */}
                    {order.fromLink ? <span className="text-caption text-muted-foreground">{DETAILS_COPY.fromLink}</span> : null}
                  </div>
                  <StatusBadge tone={chip.tone} dot>{chip.label}</StatusBadge>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

/** The thread's ⓘ: the details as a sheet, below `xl:` where there is no third pane. */
export function DetailsSheet({ orgId, conversation, details }: { orgId: string; conversation: ConversationRowDTO; details: ConversationDetailsDTO }) {
  const [open, setOpen] = useState(false);
  return (
    <HandoffSheet
      open={open}
      onOpenChange={setOpen}
      wide={HANDOFF_WIDE.SIDE}
      title={THREAD_COPY.details}
      closeLabel={THREAD_COPY.detailsClose}
      trigger={
        <Button variant="ghost" shape="icon" size="lg" aria-label={THREAD_COPY.details}>
          <Icon name="info" size="md" />
        </Button>
      }
    >
      <DetailsBody orgId={orgId} conversation={conversation} details={details} />
    </HandoffSheet>
  );
}
