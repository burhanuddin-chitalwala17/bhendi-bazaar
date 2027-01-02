"use client";

import { BuyerPreview } from "@/components/shared/forms/product/BuyerPreview";
import { PreviewPanel } from "@/components/shared/forms/product/ReadyPreview";
import { SellPlaces } from "@/components/channel/SellPlaces";
import { PREVIEW_COPY } from "@/components/channel/sell-places-copy";
import { paiseToRupees } from "@/lib/format";
import { useIsDesktopUp } from "@/hooks/core/useMediaQuery";
import { CategoryPicker, categoryPathOf } from "@/components/shared/forms/product/CategoryPicker";
import type { CategoryOption } from "./chat-categories";
import { ROUTES } from "@server/shared/routes";
import { CHAT_COPY } from "./chat-copy";
import type { ChatScreenState } from "./useChatScreen";

/**
 * The preview beside the chat from `lg:` (sale-preview Q1): the buyer's view of what is saved, and where it will sell under it.
 * It follows the chat's own reads, so it refreshes as each answer saves. Renders nothing below `lg:`.
 */
/** The one buyer preview, fed from what the chat has saved: every photo, the words, Edit on each part while it is a draft. */
export function ChatBuyerPreview({ screen, categories }: { screen: ChatScreenState; categories?: CategoryOption[] }) {
  const product = screen.dto?.product;
  if (!product) return null;
  const saved = (product.media ?? []).filter((m) => m.kind === "IMAGE").map((m) => ({ kind: "IMAGE" as const, ref: m.ref, isThumbnail: m.isThumbnail }));
  const extra = screen.photos.landed.filter((ref) => !saved.some((m) => m.ref === ref)).map((ref) => ({ kind: "IMAGE" as const, ref, isThumbnail: false }));
  const media = [...saved, ...extra];
  if (!media.some((m) => m.isThumbnail) && media[0]) media[0] = { ...media[0], isThumbnail: true };
  return (
    <BuyerPreview
      name={product.name === null ? "" : product.name}
      description={product.description ?? ""}
      price={product.price ? paiseToRupees(product.price) : 0}
      media={media}
      keyFeatures={product.keyFeatures ?? []}
      stock={product.stock && product.stock.length > 0 ? product.stock.reduce((n, row) => n + row.quantity, 0) : null}
      weightGrams={product.weight ? Math.round(product.weight * 1000) : null}
      onSave={screen.onSale ? undefined : screen.savePart}
      category={categories ? <PreviewCategory screen={screen} categories={categories} /> : undefined}
    />
  );
}

/** Below `lg:` the panel is absent, so the same preview stands in the chat once something was written, with its Edit buttons. */
export function ChatPreviewCard({ screen, categories }: { screen: ChatScreenState; categories?: CategoryOption[] }) {
  if (useIsDesktopUp() || !screen.dto?.product.name) return null;
  return (
    <section aria-label={PREVIEW_COPY.title} className="space-y-2">
      <h2 className="text-label font-semibold text-foreground">{PREVIEW_COPY.title}</h2>
      <ChatBuyerPreview screen={screen} categories={categories} />
    </section>
  );
}

export function ChatPreviewPanel({ screen, team, categories }: { screen: ChatScreenState; team: boolean; categories?: CategoryOption[] }) {
  const product = screen.dto?.product;
  const productId = screen.draft.productId;
  if (!product || !productId) return null;
  // A draft's name is null until typed; the preview shows an empty one, never a made-up one.
  const name = product.name === null ? "" : product.name;
  return (
    <PreviewPanel
      label={CHAT_COPY.summary}
      className="lg:col-span-4"
      note={PREVIEW_COPY.showingSaved}
      unchecked={product.marked ?? 0}
      preview={<ChatBuyerPreview screen={screen} categories={categories} />}
      places={
        <SellPlaces
          readOnly={screen.onSale}
          state={screen.places}
          ticks={screen.ticks}
          orgId={screen.orgId}
          productId={productId}
          productName={name}
          onSale={screen.onSale}
          team={team}
          chatHref={team ? ROUTES.admin.productChat(productId) : ROUTES.org.productChat(screen.orgId, productId)}
        />
      }
    />
  );
}

/** The category under the title: the path as text, and while it is a draft a picker to change it, saved as a field set. */
function PreviewCategory({ screen, categories }: { screen: ChatScreenState; categories: CategoryOption[] }) {
  const id = screen.dto?.product.categoryId ?? "";
  if (screen.onSale) return id ? <p className="text-small text-muted-foreground">{categoryPathOf(id, categories)}</p> : null;
  return (
    <div className="pt-2">
      <CategoryPicker id="preview-category" value={id} categories={categories} onChange={(next) => void screen.sendFields({ categoryId: next })} />
    </div>
  );
}
