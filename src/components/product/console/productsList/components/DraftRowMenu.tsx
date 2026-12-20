"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DRAFTS_LIST_COPY, PRODUCT_CONSOLE_COPY } from "../../console-copy";
import { CHAT_COPY } from "@/components/listing/chat/chat-copy";
import { ROUTES } from "@server/shared/routes";

/**
 * A draft row's actions (ux.md S1): Continue, which is also its own button, and "Remove draft…". Archive, Delete and
 * "See it live" are not offered: a draft was never on sale (R9).
 */
export function DraftRowMenu({
  draft,
  productsBasePath,
  onRemove,
}: {
  draft: { id: string; name: string };
  productsBasePath: string;
  onRemove: () => void;
}) {
  const label = draft.name.trim() || DRAFTS_LIST_COPY.untitled;
  const team = productsBasePath === ROUTES.admin.products;
  const continueHref = `${productsBasePath}/${draft.id}/edit`;
  return (
    <div className="flex items-center gap-1">
      <Button asChild size="sm" variant="outline" className="min-h-10">
        <Link prefetch={false} href={continueHref}>
          {DRAFTS_LIST_COPY.continue}
        </Link>
      </Button>
      {/* Non-modal, as the on-sale row's menu is: a modal menu handing off to the sheet can leave the body locked. */}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" shape="icon" aria-label={PRODUCT_CONSOLE_COPY.rowMenu.actionsFor(label)}>
            <Icon name="more" size="sm" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <Link prefetch={false} href={continueHref}>
              <Icon name="edit" />
              {DRAFTS_LIST_COPY.continue}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link prefetch={false} href={`${productsBasePath}/${draft.id}/chat`}>
              <Icon name="message" />
              {team ? CHAT_COPY.chatForShop : CHAT_COPY.chat}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={onRemove}>
            <Icon name="delete" />
            {DRAFTS_LIST_COPY.removeDraft}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
