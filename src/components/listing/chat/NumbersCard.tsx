"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PickupAddressSheet } from "@/components/org/pickup-address-sheet";
import { formatCurrency } from "@/lib/format";
import { CHAT_MESSAGE, type ChatLanguage } from "@server/listing/chat/chat.types";
import { NUMBERS_COPY } from "./chat-copy";
import { DEVICE_SENTENCE, sentenceFor } from "./chat-sentences-copy";
import { guideEach, rupeesOf, showRupees } from "./chat-numbers";
import { NUMBER_KIND, NUMBER_KINDS, type NumberKind, type NumbersCardState } from "./useNumbersCard";

interface Props {
  card: NumbersCardState;
  /** Whether a typed message is being read: "Reading your answer…" at once (C5 Loading). The typing itself is the message box's. */
  reading: { busy: boolean };
  orgId: string;
  language: ChatLanguage;
  /** The category in words, for "unusual for {category}". */
  category: string;
  team: boolean;
}

/** The server's own words for a type with no "Pack of" (ux.md, Changes after sign-off); shown as they are. */
const NO_PACK_OF = CHAT_MESSAGE.NO_PACK_OF;

const BOX = {
  [NUMBER_KIND.PRICE]: NUMBERS_COPY.priceBox,
  [NUMBER_KIND.MRP]: NUMBERS_COPY.mrp,
  [NUMBER_KIND.STOCK]: NUMBERS_COPY.stockBox,
  [NUMBER_KIND.WEIGHT]: NUMBERS_COPY.weightBox,
} as const;

const ROW = {
  [NUMBER_KIND.PRICE]: NUMBERS_COPY.pricePiece,
  [NUMBER_KIND.MRP]: NUMBERS_COPY.mrp,
  [NUMBER_KIND.STOCK]: NUMBERS_COPY.stockBox,
  [NUMBER_KIND.WEIGHT]: NUMBERS_COPY.weight,
} as const;

/** What a row shows for its figure once read: "₹150", "5 pieces", "300 g". */
function shown(kind: NumberKind, text: string, place: string | null): ReactNode {
  const figure = text.trim();
  if (kind === NUMBER_KIND.PRICE || kind === NUMBER_KIND.MRP) {
    const rupees = rupeesOf(figure);
    return rupees === null ? figure : showRupees(rupees);
  }
  if (kind === NUMBER_KIND.STOCK) return `${place ? `${NUMBERS_COPY.stockAt(place)} · ` : ""}${NUMBERS_COPY.pieces(Number(figure) || 0)}`;
  return NUMBERS_COPY.grams(Number(figure) || 0);
}

function Boxes({ card, only }: { card: NumbersCardState; only?: readonly NumberKind[] }) {
  return (
    <div className="space-y-2">
      {NUMBER_KINDS.filter((kind) => !only || only.includes(kind)).map((kind) => (
        <label key={kind} className="block space-y-1">
          <span className="text-small text-muted-foreground">{BOX[kind]}</span>
          <Input
            className="min-h-10"
            inputMode={kind === NUMBER_KIND.STOCK ? "numeric" : "decimal"}
            placeholder={kind === NUMBER_KIND.PRICE ? NUMBERS_COPY.typeRupees : undefined}
            value={card.boxes[kind]}
            onChange={(e) => card.type(kind, e.target.value)}
          />
        </label>
      ))}
    </div>
  );
}

function Where({ card, orgId, team }: { card: NumbersCardState; orgId: string; team: boolean }) {
  if (card.boxes.stock.trim() === "") return null;
  if (card.places.length === 0) {
    return team ? <p role="status" className="text-small text-muted-foreground">{NUMBERS_COPY.noLocationTeam}</p> : (
      <div className="space-y-2">
        <p className="text-small text-muted-foreground">{NUMBERS_COPY.noLocation}</p>
        <PickupAddressSheet
          orgId={orgId}
          trigger={<Button type="button" variant="outline" size="sm" className="min-h-10">{NUMBERS_COPY.addAddress}</Button>}
          onAdded={(l) => card.addLocation({ id: l.id, name: l.name, isActive: l.isActive })}
        />
      </div>
    );
  }
  if (card.places.length === 1) return null;
  return (
    <div className="space-y-2">
      <p className="text-label font-semibold text-foreground">{NUMBERS_COPY.whereKept}</p>
      <div className="flex flex-wrap gap-2">
        {card.places.map((place) => (
          <Button key={place.id} type="button" size="sm" variant={card.where?.id === place.id ? "default" : "outline"} aria-pressed={card.where?.id === place.id} className="min-h-10" onClick={() => card.chooseLocation(place.id)}>
            {place.name}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** "₹500 for the set of 3, or ₹500 each?" with both as answers and what each will save (Q16); on a type without "Pack of", each or Type it only. */
function SetChoice({ card }: { card: NumbersCardState }) {
  const { said } = card;
  const price = rupeesOf(card.boxes.price);
  if (!said || price === null) return null;
  const x = showRupees(price);
  if (!card.packOf) {
    return (
      <div role="group" aria-label={NUMBERS_COPY.setOrEach(x, said.count)} className="space-y-2 rounded-field border border-border p-3">
        <p className="text-body text-foreground">{NUMBERS_COPY.asEach(x)}</p>
        <p className="text-small text-muted-foreground">{NO_PACK_OF}</p>
      </div>
    );
  }
  return (
    <div role="group" aria-label={NUMBERS_COPY.setOrEach(x, said.count)} className="space-y-2">
      <p className="text-body text-foreground">{NUMBERS_COPY.setOrEach(x, said.count)}</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" variant={said.as === "set" ? "default" : "outline"} aria-pressed={said.as === "set"} className="h-auto min-h-10 flex-1 flex-col items-start whitespace-normal py-2 text-left" onClick={() => card.chooseSet("set")}>
          <span>{NUMBERS_COPY.asSet(x, said.count)}</span>
          <span className="text-small font-normal">{NUMBERS_COPY.asSetSaves(x, said.count, guideEach(price, said.count))}</span>
        </Button>
        <Button type="button" variant={said.as === "each" ? "default" : "outline"} aria-pressed={said.as === "each"} className="h-auto min-h-10 flex-1 flex-col items-start whitespace-normal py-2 text-left" onClick={() => card.chooseSet("each")}>
          <span>{NUMBERS_COPY.asEach(x)}</span>
          <span className="text-small font-normal">{NUMBERS_COPY.asEachSaves(x)}</span>
        </Button>
      </div>
    </div>
  );
}

/**
 * Price, stock and packed weight (listing-chat C5): typed in words, read into boxes, shown back, and saved only on All correct.
 * Nothing here is ever suggested (programme Q18). The card's words are English; the sentence it answers with follows the chat's
 * language (Q15).
 */
export function NumbersCard({ card, reading, orgId, language, category, team }: Props) {
  const place = card.where?.name ?? null;

  if (!card.checking) {
    return (
      <section aria-label={NUMBERS_COPY.title} className="space-y-3 rounded-card border border-border bg-card p-4">
        <h3 className="text-label font-semibold text-foreground">{NUMBERS_COPY.title}</h3>
        <p className="text-small text-muted-foreground">{NUMBERS_COPY.hint}</p>
        {reading.busy && <p role="status" className="text-small text-muted-foreground">{NUMBERS_COPY.reading}</p>}
        {card.plainDigits && <p role="alert" className="text-small text-destructive">{sentenceFor(DEVICE_SENTENCE.NUMBERS_DIGITS, language)}</p>}
        <Button type="button" variant={card.plainDigits ? "default" : "ghost"} size="sm" className="min-h-10" onClick={card.toBoxes}>{NUMBERS_COPY.typeIt}</Button>
      </section>
    );
  }

  // Rows are what a read found, shown back; every other figure is a box to type, so nothing is ever filled in for the shop (Q18).
  const rows = NUMBER_KINDS.filter((kind) => card.readKinds.includes(kind) && card.boxes[kind].trim() !== "");
  const boxed = NUMBER_KINDS.filter((kind) => !rows.includes(kind) && (kind !== NUMBER_KIND.MRP || card.boxes.mrp.trim() !== ""));
  return (
    <section aria-label={rows.length > 0 ? NUMBERS_COPY.check : NUMBERS_COPY.title} className="space-y-3 rounded-card border border-border bg-card p-4">
      <h3 className="text-label font-semibold text-foreground">{rows.length > 0 ? NUMBERS_COPY.check : NUMBERS_COPY.title}</h3>
      {rows.length === 0 && <p className="text-small text-muted-foreground">{NUMBERS_COPY.hint}</p>}
      {reading.busy && <p role="status" className="text-small text-muted-foreground">{NUMBERS_COPY.reading}</p>}
      {card.plainDigits && <p role="alert" className="text-small text-destructive">{sentenceFor(DEVICE_SENTENCE.NUMBERS_DIGITS, language)}</p>}
      <SetChoice card={card} />
      <ul className="space-y-2">
        {rows.map((kind) => {
          const done = card.confirmed.includes(kind);
          return (
            <li key={kind} className="flex items-center justify-between gap-3">
              <span className="min-w-0 break-words text-body">
                {(kind === NUMBER_KIND.PRICE && card.said?.as === "set" ? NUMBERS_COPY.price : ROW[kind])} · <span className="font-medium">{shown(kind, card.boxes[kind], place)}</span>
              </span>
              <span className="flex shrink-0 gap-1">
                <Button type="button" size="sm" variant={done ? "default" : "outline"} aria-pressed={done} className="min-h-10" onClick={() => card.confirm(kind)}>{NUMBERS_COPY.yes}</Button>
                <Button type="button" size="sm" variant="ghost" className="min-h-10" onClick={() => card.change(kind)}>{kind === NUMBER_KIND.PRICE ? NUMBERS_COPY.typeIt : NUMBERS_COPY.change}</Button>
              </span>
            </li>
          );
        })}
      </ul>
      {boxed.length > 0 && <Boxes card={card} only={boxed} />}
      {card.unusual && (
        <p role="alert" className="text-small text-destructive">
          {sentenceFor(DEVICE_SENTENCE.UNUSUAL, language, { x: showRupees(Number(card.unusual.figure) || 0), category: card.unusual.category ?? category })}
        </p>
      )}
      {card.boxes.stock.trim() !== "" && <Where card={card} orgId={orgId} team={team} />}
      <p className="text-small text-muted-foreground">{NUMBERS_COPY.never}</p>
      {card.problem !== null && <p role="alert" className="text-small text-destructive">{card.problem || NUMBERS_COPY.failed}</p>}
      {card.hint && !card.problem && <p role="status" className="text-small text-muted-foreground">{NUMBERS_COPY.confirmEach}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="min-h-11" pending={card.busy} onClick={() => void card.send()}>
          {card.problem !== null ? NUMBERS_COPY.tryAgain : NUMBERS_COPY.allCorrect}
        </Button>
        <Button type="button" variant="ghost" className="min-h-10" onClick={card.startOver}>{NUMBERS_COPY.change}</Button>
      </div>
    </section>
  );
}
