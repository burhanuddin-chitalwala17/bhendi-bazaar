"use client";

import { BuyerPreview } from "@/components/shared/forms/product/BuyerPreview";
import { PreviewPanel } from "@/components/shared/forms/product/ReadyPreview";
import { SellPlaces } from "@/components/channel/SellPlaces";
import { PREVIEW_COPY } from "@/components/channel/sell-places-copy";
import { paiseToRupees } from "@/lib/format";
import { ROUTES } from "@server/shared/routes";
import { CHAT_COPY } from "./chat-copy";
import type { ChatScreenState } from "./useChatScreen";

/**
 * The preview beside the chat from `lg:` (sale-preview Q1): the buyer's view of what is saved, and where it will sell under it.
 * It follows the chat's own reads, so it refreshes as each answer saves. Renders nothing below `lg:`.
 */
export function ChatPreviewPanel({ screen, team }: { screen: ChatScreenState; team: boolean }) {
  const product = screen.dto?.product;
  const productId = screen.draft.productId;
  if (!product || !productId) return null;
  // A draft's name is null until typed; the preview shows an empty one, never a made-up one.
  const name = product.name === null ? "" : product.name;
  const cover = product.thumbnail ?? null;
  return (
    <PreviewPanel
      label={CHAT_COPY.summary}
      className="lg:col-span-4"
      note={PREVIEW_COPY.showingSaved}
      unchecked={product.marked ?? 0}
      preview={
        <BuyerPreview
          name={name}
          description={product.description ?? ""}
          price={product.price ? paiseToRupees(product.price) : 0}
          media={cover ? [{ kind: "IMAGE", ref: cover, isThumbnail: true }] : []}
        />
      }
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
