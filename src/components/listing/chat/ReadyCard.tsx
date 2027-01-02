"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { ReadyCard as SaleReadyCard } from "@/components/shared/forms/product/ReadyCard";
import type { ChatLanguage } from "@server/listing/chat/chat.types";
import { ROUTES } from "@server/shared/routes";
import { READY_COPY } from "./chat-copy";
import { DEVICE_SENTENCE, sentenceFor } from "./chat-sentences-copy";
import { PUT, type PutFromChat } from "./usePutFromChat";
import type { ChatScreenState } from "./useChatScreen";

interface Props {
  screen: ChatScreenState;
  language: ChatLanguage;
  /** Fields still holding a suggestion nobody has checked (C7 Partial): said under the sentence, never stopping it. */
  unchecked: number;
  team: boolean;
}

/** The form at Review with the preview already up: "Preview" from the chat (sale-preview R6, D9). */
export const previewHref = (
  orgId: string,
  productId: string,
  team: boolean,
): string =>
  `${team ? ROUTES.admin.editProductAt(productId, "review") : ROUTES.org.editProductAt(orgId, productId, "review")}&preview=1`;

/** The ready line is the sentence, the card's facts, Preview and Put on sale naming where it goes (listing-chat C7; sale-preview P1). */
export function ReadyCard({ screen, language, unchecked, team }: Props) {
  const router = useRouter();
  const put: PutFromChat = screen.put;
  const product = screen.dto?.product;
  const productId = screen.draft.productId;
  const card = useRef<HTMLDivElement>(null);
  // It appears under the card the shop just finished: bring Put on sale into view once.
  useEffect(() => {
    card.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, []);
  return (
    <div ref={card}>
      <SaleReadyCard
        name={
          product?.name === undefined || product.name === null
            ? ""
            : product.name
        }
        photo={product?.thumbnail ?? null}
        price={product?.price === undefined ? null : product.price}
        stock={(product?.stock ?? []).reduce((n, row) => n + row.quantity, 0)}
        unchecked={unchecked}
        uncheckedLine={sentenceFor(DEVICE_SENTENCE.UNCHECKED, language, {
          n: unchecked,
        })}
        sentence={sentenceFor("ready", language)}
        where={screen.ticks.where}
        busy={put.busy}
        retry={put.state === PUT.FAILED || put.state === PUT.NEEDS_REASON}
        onPreview={() =>
          productId && router.push(previewHref(screen.orgId, productId, team))
        }
        onPut={() => void put.put(screen.ticks.tickedNow())}
        notes={
          <>
            {put.state === PUT.FAILED && (
              <p role="alert" className="text-small text-destructive">
                {sentenceFor(DEVICE_SENTENCE.PUT_FAILED, language)}
              </p>
            )}
            {put.state === PUT.STILL_WAITING && (
              <p role="alert" className="text-small text-destructive">
                {READY_COPY.stillWaiting}
              </p>
            )}
            {put.state === PUT.ALREADY && (
              <p role="status" className="text-small text-muted-foreground">
                {sentenceFor(DEVICE_SENTENCE.ALREADY_ON_SALE, language)}
              </p>
            )}
            {put.state === PUT.NEEDS_REASON && (
              <p role="alert" className="text-small text-destructive">
                {put.reasonMessage}
              </p>
            )}
          </>
        }
      />
    </div>
  );
}
