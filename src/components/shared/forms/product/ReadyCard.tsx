"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format";
import { READY_CARD_COPY } from "@/components/channel/sell-places-copy";

export interface ReadyCardProps {
  name: string;
  photo: string | null;
  /** Paise; null until one is set. */
  price: number | null;
  stock: number;
  unchecked: number;
  /** "Bhendi-Bazaar.Com and Amazon": every place the button sends to, so the tap confirms the ticks (programme Q10). */
  where: string;
  busy: boolean;
  /** The first line; the chat says it in the chat's language. Absent on the form's Review, which has the card's facts only. */
  sentence?: string;
  /** The unchecked-suggestions line in the caller's words; defaults to English. */
  uncheckedLine?: string;
  /** Only in the form: a marketplace still asking something, said once with Answer now and Later. */
  asking?: { marketplace: string; facts: string } | null;
  onAnswer?: () => void;
  onLater?: () => void;
  onPreview: () => void;
  onPut: () => void;
  /** Notes under the facts: a failed sale, a conflict. */
  notes?: ReactNode;
  /** After a failed tap the button reads Try again. */
  retry?: boolean;
}

/** The ready card (sale-preview P1, D8): the product as it stands, Preview, and Put on sale naming where it goes. */
export function ReadyCard(props: ReadyCardProps) {
  const { name, photo, price, stock, unchecked, where, busy, sentence, uncheckedLine, asking, notes, retry } = props;
  return (
    <section aria-label={READY_CARD_COPY.putOnSale} className="space-y-3 rounded-card border border-border bg-card p-4">
      {sentence && <p className="whitespace-pre-line text-body text-foreground">{sentence}</p>}
      <div className="flex items-start gap-3">
        {photo && <Image src={photo} alt="" width={64} height={64} sizes="64px" className="size-16 shrink-0 rounded-field bg-muted object-cover" />}
        <div className="min-w-0 space-y-0.5">
          <p className="line-clamp-2 break-words font-semibold text-foreground">{name}</p>
          <p className="text-small text-muted-foreground">{READY_CARD_COPY.priceStock(formatCurrency(price === null ? 0 : price), stock)}</p>
          <p className="text-small font-medium text-success">{READY_CARD_COPY.readyLine}</p>
        </div>
      </div>
      {unchecked > 0 && <p className="text-small text-muted-foreground">{uncheckedLine ?? READY_CARD_COPY.unchecked(unchecked)}</p>}
      {asking && (
        <div className="space-y-2">
          <p className="text-small text-muted-foreground">{READY_CARD_COPY.optional(asking.marketplace, asking.facts)}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" className="min-h-10" onClick={props.onAnswer}>{READY_CARD_COPY.answerNow}</Button>
            <Button type="button" variant="outline" size="sm" className="min-h-10" onClick={props.onLater}>{READY_CARD_COPY.later}</Button>
          </div>
        </div>
      )}
      {notes}
      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        <Button type="button" className="h-auto min-h-11 whitespace-normal" pending={busy} onClick={props.onPut}>
          {retry ? READY_CARD_COPY.tryAgain : READY_CARD_COPY.putOnSaleTo(where)}
        </Button>
        <Button type="button" variant="outline" className="min-h-11 lg:hidden" onClick={props.onPreview}>{READY_CARD_COPY.preview}</Button>
      </div>
    </section>
  );
}
