"use client";

import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@server/shared/routes";
import { CHAT_SWITCH } from "@server/listing/chat/chat.types";
import { CHAT_COPY } from "./chat-copy";
import { countSwitch } from "./useChatSwitch";

/**
 * The form's header button (C10): back to the product's chat, which opens on its first unanswered question. A product not yet
 * made (no draft) goes back to the new-product chat. The team's goes to the shop's chat page and is not counted.
 */
export function BackToChat({ orgId, productId, team, returnFrom = null }: { orgId: string; productId: string | null; team: boolean; returnFrom?: string | null }) {
  const href = team && productId ? ROUTES.admin.productChat(productId) : productId ? ROUTES.org.productChat(orgId, productId) : ROUTES.org.newProduct(orgId, returnFrom ?? undefined);
  return (
    <Button asChild variant="outline" size="sm">
      <Link
        href={href}
        prefetch={false}
        onClick={() => {
          if (!team && productId) countSwitch(orgId, productId, CHAT_SWITCH.TO_CHAT, null);
        }}
      >
        <Icon name="message" size="sm" />
        {CHAT_COPY.backToChat}
      </Link>
    </Button>
  );
}
