"use client";

import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Money } from "@/components/shared/Money";
import { formatTime } from "@/lib/format";
import { ROUTES } from "@server/shared/routes";
import { CHECKOUT_LINE_STATE } from "@server/cart/checkout-link.types";
import type { OrderCardLineDTO } from "@server/inbox/inbox-order.types";
import { ORDER_CARD_COPY } from "./inbox-copy";
import { useOrderCard } from "./useOrderCard";
import { useSendCheckoutLink } from "./useSendCheckoutLink";

const STATE_LINE: Record<OrderCardLineDTO["state"], string> = {
  [CHECKOUT_LINE_STATE.IN_STOCK]: ORDER_CARD_COPY.inStock,
  [CHECKOUT_LINE_STATE.OUT_OF_STOCK]: ORDER_CARD_COPY.outOfStock,
  [CHECKOUT_LINE_STATE.GONE]: ORDER_CARD_COPY.gone,
};

function Line({ line }: { line: OrderCardLineDTO }) {
  const left = line.state !== CHECKOUT_LINE_STATE.IN_STOCK;
  return (
    <li className="flex items-center gap-3">
      <span className="relative size-12 shrink-0 overflow-hidden rounded-field bg-background">
        {line.thumbnail && <Image src={line.thumbnail} alt="" fill sizes="48px" className="object-cover" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("line-clamp-2 text-small font-medium", left && "line-through")}>{line.name ?? ORDER_CARD_COPY.unknownItem}</span>
        <span className={cn("block text-caption", left ? "text-destructive" : "text-muted-foreground")}>
          {ORDER_CARD_COPY.quantity(line.quantity)} · {STATE_LINE[line.state]}
        </span>
      </span>
      {line.unitPaise !== null && <Money paise={line.unitPaise * line.quantity} className={cn("text-small", left && "line-through")} />}
    </li>
  );
}

/**
 * A buyer's cart as an order (inbox-whatsapp ux.md "Order card"): our prices today, what is in stock,
 * and Send checkout link while free replies are open.
 */
export function OrderCard({ orgId, messageId }: { orgId: string; messageId: string }) {
  const { data: card, loading, error, refetch } = useOrderCard(orgId, messageId);
  const { send, refused } = useSendCheckoutLink(orgId, messageId, () => void refetch());

  if (!card) {
    return <p className="text-small text-muted-foreground">{loading || !error ? ORDER_CARD_COPY.loading : ORDER_CARD_COPY.unreadable}</p>;
  }
  return (
    <div className="flex w-full flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {card.lines.map((line, i) => (
          <Line key={line.productId ?? `unknown-${i}`} line={line} />
        ))}
      </ul>
      {card.inStock === 0 ? (
        <p className="text-small font-medium">{ORDER_CARD_COPY.nothingInStock}</p>
      ) : (
        <div className="flex flex-col gap-0.5">
          <p className="text-body font-semibold">
            <Money paise={card.totalPaise} /> {ORDER_CARD_COPY.total(card.inStock)}
          </p>
          <p className="text-caption text-muted-foreground">{ORDER_CARD_COPY.pricesToday}</p>
        </div>
      )}
      {card.order ? (
        <Link href={ROUTES.org.order(orgId, card.order.id)} className="text-small font-medium text-primary underline">
          {ORDER_CARD_COPY.ordered(card.order.code)}
        </Link>
      ) : (
        <>
          {card.linkSentAt && <p className="text-caption text-muted-foreground">{ORDER_CARD_COPY.sent(formatTime(card.linkSentAt))}</p>}
          {card.inStock > 0 && !card.windowOpen && <p className="text-caption text-muted-foreground">{ORDER_CARD_COPY.windowShut}</p>}
          {card.inStock > 0 && card.windowOpen && (
            <Button
              variant={card.linkSentAt ? "secondary" : "default"}
              size="sm"
              className="self-start"
              disabled={send.isLoading}
              onClick={() => void send.mutate().catch(() => undefined)}
            >
              {send.isLoading ? ORDER_CARD_COPY.sending : card.linkSentAt ? ORDER_CARD_COPY.sendAgain : ORDER_CARD_COPY.send}
            </Button>
          )}
          {refused && !send.isLoading && <p className="text-caption text-destructive">{refused}</p>}
          {send.error && !send.isLoading && (
            <p className="flex flex-wrap items-center gap-x-2 text-caption text-destructive">
              {ORDER_CARD_COPY.notSent}
              <Button variant="link" size="sm" className="px-2 font-semibold" onClick={() => void send.mutate().catch(() => undefined)}>
                {ORDER_CARD_COPY.tryAgain}
              </Button>
            </p>
          )}
        </>
      )}
    </div>
  );
}
