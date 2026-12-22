"use client";

import { Button } from "@/components/ui/button";
import type { ChatLanguage } from "@server/listing/chat/chat.types";
import { READY_COPY } from "./chat-copy";
import { DEVICE_SENTENCE, sentenceFor } from "./chat-sentences-copy";
import { PUT, type PutFromChat } from "./usePutFromChat";

interface Props {
  put: PutFromChat;
  language: ChatLanguage;
  /** Fields still holding a suggestion nobody has checked (C7 Partial): said under the sentence, never stopping it. */
  unchecked: number;
}

/** "That's everything buyers on Bhendi-Bazaar.Com need. Your product is ready." with Put on sale (listing-chat C7). The ready card is sale-preview's. */
export function ReadyCard({ put, language, unchecked }: Props) {
  return (
    <section aria-label={READY_COPY.putOnSale} className="space-y-3 rounded-card border border-border bg-card p-4">
      <p className="whitespace-pre-line text-body text-foreground">{sentenceFor("ready", language)}</p>
      {unchecked > 0 && <p className="text-small text-muted-foreground">{sentenceFor(DEVICE_SENTENCE.UNCHECKED, language, { n: unchecked })}</p>}
      {put.state === PUT.FAILED && <p role="alert" className="text-small text-destructive">{sentenceFor(DEVICE_SENTENCE.PUT_FAILED, language)}</p>}
      {put.state === PUT.STILL_WAITING && <p role="alert" className="text-small text-destructive">{READY_COPY.stillWaiting}</p>}
      {put.state === PUT.ALREADY && <p role="status" className="text-small text-muted-foreground">{sentenceFor(DEVICE_SENTENCE.ALREADY_ON_SALE, language)}</p>}
      {put.state === PUT.NEEDS_REASON && <p role="alert" className="text-small text-destructive">{put.reasonMessage}</p>}
      <Button type="button" className="min-h-11" pending={put.busy} onClick={() => void put.put()}>
        {put.state === PUT.FAILED || put.state === PUT.NEEDS_REASON ? READY_COPY.tryAgain : READY_COPY.putOnSale}
      </Button>
    </section>
  );
}
