"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { ListingSource } from "@server/channels/channel-connection.types";
import { ROUTES } from "@server/shared/routes";

import { BULK } from "./bulk-publish-copy";

/**
 * The Products page's "Put on a channel" (a01d0ae1:docs/specs/bulk-publish/ux.md Entry points, Q8): a picker of the channels whose card
 * offers the bulk page. Opening it is not paid; the bulk page locks its own Send, as from the card.
 */
export function BulkEntryMenu({ orgId, channels }: { orgId: string; channels: readonly { channel: ListingSource; label: string }[] }) {
  if (channels.length === 0) return null;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          <Icon name="send" size="sm" />
          {BULK.productsEntry}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {channels.map(({ channel, label }) => (
          <DropdownMenuItem key={channel} asChild>
            <Link prefetch={false} href={ROUTES.org.channelBulk(orgId, channel)}>
              {label}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
