"use client";

import { useState, type ReactNode } from "react";
import NextImage from "next/image";
import { Icon } from "@/components/ui/icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PriceDisplay } from "@/components/shared/PriceDisplay";
import { StockStatus } from "@/components/shared/StockStatus";
import { rupeesToPaise } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ProductMediaInput } from "@server/catalog/media";
import { PRODUCT_PAGE_COPY } from "@/components/product/product-copy";
import { BUYER_PREVIEW_COPY } from "./product-copy";

/** The parts a shop can change from the preview, in place. */
export type PreviewPart = "name" | "price" | "stock" | "weight" | "keyFeatures" | "description";

/** A saved change from the preview: the part and what was typed. Resolves to a message when it was refused. */
export type PreviewSave = (part: PreviewPart, value: string) => Promise<string | null>;

interface Props {
  name: string;
  description: string;
  /** Rupees. */
  price: number;
  salePrice?: number;
  media: ProductMediaInput[];
  keyFeatures?: string[];
  /** Pieces in stock; the buyer sees only a low-stock warning, the shop sees the number while editing. */
  stock?: number | null;
  /** Packed weight in grams; never shown to a buyer, so only while editing. */
  weightGrams?: number | null;
  /** The shop's name, above the title, as the product page shows it. */
  shopName?: string;
  /** Given, every part edits in place: tap the pencil, type, Save. */
  onSave?: PreviewSave;
  /** The category, shown under the title as the store's breadcrumb would; given a picker, the shop changes it there. */
  category?: ReactNode;
}

/**
 * The product as a buyer will see it (product-form R3, Q19): the product page's own order and type — gallery with thumbnails, shop,
 * title, price with "Inclusive of all taxes", key features, then "Product details". The one preview, in the chat, the new-product
 * form and the edit screen alike. Display only: what is charged is recomputed by the server from the saved price (Invariant 1).
 */
export function BuyerPreview({ name, description, price, salePrice, media, keyFeatures = [], stock = null, weightGrams = null, shopName, onSave, category }: Props) {
  const [expanded, setExpanded] = useState(false);
  const photos = media.filter((item) => item.kind === "IMAGE");
  const coverIndex = Math.max(0, photos.findIndex((item) => item.isThumbnail));
  const [active, setActive] = useState<number | null>(null);
  const shown = photos[active ?? coverIndex] ?? null;
  const hasVideo = media.some((item) => item.kind !== "IMAGE");
  const pricePaise = Number.isFinite(price) && price > 0 ? rupeesToPaise(price) : 0;
  const salePaise = salePrice != null && Number.isFinite(salePrice) && salePrice > 0 ? rupeesToPaise(salePrice) : null;

  return (
    <article className="space-y-4 rounded-card border border-border bg-background p-3">
      <div className="space-y-2">
        <div className="relative aspect-square w-full overflow-hidden rounded-card bg-muted">
          {shown ? (
            <NextImage src={shown.ref} alt={name} fill sizes="(min-width: 1024px) 25vw, 100vw" className="object-cover" />
          ) : (
            <span className="absolute inset-0 flex items-center justify-center text-small text-muted-foreground">{BUYER_PREVIEW_COPY.noCoverYet}</span>
          )}
          {photos.length > 1 && (
            <span className="absolute bottom-2 right-2 rounded-full bg-foreground/80 px-2 py-0.5 text-caption text-background">
              {BUYER_PREVIEW_COPY.position((active ?? coverIndex) + 1, photos.length)}
            </span>
          )}
        </div>
        {(photos.length > 1 || hasVideo) && (
          <div className="no-scrollbar flex gap-2 overflow-x-auto">
            {photos.map((item, i) => (
              <Button
                key={item.ref}
                type="button"
                variant="ghost"
                aria-label={BUYER_PREVIEW_COPY.photo(i + 1)}
                aria-pressed={i === (active ?? coverIndex)}
                onClick={() => setActive(i)}
                className={cn("relative size-14 shrink-0 overflow-hidden rounded-field border-2 p-0", i === (active ?? coverIndex) ? "border-foreground" : "border-transparent")}
              >
                <NextImage src={item.ref} alt="" fill sizes="56px" className="object-cover" />
              </Button>
            ))}
            {hasVideo && (
              <span className="flex size-14 shrink-0 items-center justify-center rounded-field bg-muted">
                <Icon name="video" size="md" tone="muted" label={BUYER_PREVIEW_COPY.video} />
              </span>
            )}
          </div>
        )}
      </div>

      <div className="space-y-1">
        {shopName && <p className="text-small font-medium text-primary">{shopName}</p>}
        <Inline part="name" value={name} onSave={onSave} label={BUYER_PREVIEW_COPY.labels.name}>
          <h3 className="break-words font-display text-title font-display-weight display-case text-foreground">{name || BUYER_PREVIEW_COPY.noName}</h3>
        </Inline>
        {category}
      </div>

      <div className="space-y-1">
        <Inline part="price" value={price > 0 ? String(price) : ""} onSave={onSave} label={BUYER_PREVIEW_COPY.labels.price} inputMode="decimal">
          {pricePaise > 0 ? <PriceDisplay price={pricePaise} salePrice={salePaise} size="lg" /> : <p className="text-body text-muted-foreground">{BUYER_PREVIEW_COPY.noPrice}</p>}
        </Inline>
        {pricePaise > 0 && <p className="text-caption text-muted-foreground">{PRODUCT_PAGE_COPY.details.inclusiveOfTaxes}</p>}
        {onSave ? (
          <>
            <Inline part="stock" value={stock !== null ? String(stock) : ""} onSave={onSave} label={BUYER_PREVIEW_COPY.labels.stock} inputMode="numeric">
              <p className="text-small text-muted-foreground">{stock !== null ? BUYER_PREVIEW_COPY.inStock(stock) : BUYER_PREVIEW_COPY.noStock}</p>
            </Inline>
            <Inline part="weight" value={weightGrams !== null ? String(weightGrams) : ""} onSave={onSave} label={BUYER_PREVIEW_COPY.labels.weight} inputMode="numeric">
              <p className="text-small text-muted-foreground">{weightGrams !== null ? BUYER_PREVIEW_COPY.weight(weightGrams) : BUYER_PREVIEW_COPY.noWeight}</p>
            </Inline>
          </>
        ) : (
          stock !== null && <StockStatus stock={stock} variant="warn-only" />
        )}
      </div>

      {(keyFeatures.length > 0 || onSave) && (
        <Inline part="keyFeatures" value={keyFeatures.join("\n")} onSave={onSave} label={BUYER_PREVIEW_COPY.labels.keyFeatures} multiline hint={BUYER_PREVIEW_COPY.onePerLine}>
          {keyFeatures.length > 0 ? (
            <ul className="list-disc space-y-0.5 ps-5 text-small text-foreground">
              {keyFeatures.map((feature) => <li key={feature}>{feature}</li>)}
            </ul>
          ) : (
            <p className="text-small text-muted-foreground">{BUYER_PREVIEW_COPY.noFeatures}</p>
          )}
        </Inline>
      )}

      {(description || onSave) && (
        <div className="space-y-2">
          <h4 className="font-display text-body font-display-weight display-case text-foreground">{PRODUCT_PAGE_COPY.details.heading}</h4>
          <Inline part="description" value={description} onSave={onSave} label={BUYER_PREVIEW_COPY.labels.description} multiline>
            {description ? (
              <div>
                <p className={expanded ? "whitespace-pre-line text-small text-muted-foreground" : "line-clamp-4 whitespace-pre-line text-small text-muted-foreground"}>{description}</p>
                {!expanded && description.length > 160 && (
                  <Button type="button" variant="link" size="sm" className="px-0" onClick={() => setExpanded(true)}>
                    {BUYER_PREVIEW_COPY.more}
                  </Button>
                )}
              </div>
            ) : (
              <p className="text-small text-muted-foreground">{BUYER_PREVIEW_COPY.noDescription}</p>
            )}
          </Inline>
        </div>
      )}
    </article>
  );
}

/** One part, shown as the buyer sees it, with a pencil that turns it into a box with Save and Cancel right there. */
function Inline({
  part,
  value,
  onSave,
  label,
  multiline = false,
  inputMode,
  hint,
  children,
}: {
  part: PreviewPart;
  value: string;
  onSave?: PreviewSave;
  label: string;
  multiline?: boolean;
  inputMode?: "decimal" | "numeric";
  hint?: string;
  children: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!onSave) return <>{children}</>;

  const start = () => {
    setText(value);
    setError(null);
    setEditing(true);
  };
  const save = async () => {
    if (text.trim() === "") return setError(BUYER_PREVIEW_COPY.empty);
    setBusy(true);
    const problem = await onSave(part, text.trim());
    setBusy(false);
    if (problem) return setError(problem);
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="space-y-2">
        {multiline ? (
          <Textarea aria-label={label} value={text} rows={part === "description" ? 6 : 4} autoFocus onChange={(e) => setText(e.target.value)} />
        ) : (
          <Input aria-label={label} value={text} inputMode={inputMode} autoFocus onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void save()} />
        )}
        {hint && <p className="text-caption text-muted-foreground">{hint}</p>}
        {error && <p role="alert" className="text-small text-destructive">{error}</p>}
        <div className="flex gap-2">
          <Button type="button" size="sm" className="min-h-10" pending={busy} onClick={() => void save()}>{BUYER_PREVIEW_COPY.save}</Button>
          <Button type="button" size="sm" variant="ghost" className="min-h-10" onClick={() => setEditing(false)}>{BUYER_PREVIEW_COPY.cancel}</Button>
        </div>
      </div>
    );
  }
  return (
    <div className="group flex items-start gap-2">
      <div className="min-w-0 flex-1">{children}</div>
      <Button type="button" variant="ghost" shape="icon" size="sm" aria-label={BUYER_PREVIEW_COPY.edit(label)} onClick={start}>
        <Icon name="edit" size="sm" />
      </Button>
    </div>
  );
}
