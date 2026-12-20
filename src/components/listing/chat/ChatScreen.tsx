"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Skeleton } from "@/components/ui/skeleton";
import { PageShell, PageHeader } from "@/components/shared/page-shell";
import { StatusBadge } from "@/components/shared/badges/StatusBadge";
import { EmptyState } from "@/components/shared/states/EmptyState";
import { ErrorState } from "@/components/shared/states/ErrorState";
import { CarryOnNotice } from "@/components/shared/forms/product/CarryOnNotice";
import { useProducts } from "@/components/product/console/useProducts";
import { formatCurrency } from "@/lib/format";
import type { PortalNavKey } from "@/components/layout/portal-nav";
import { ROUTES } from "@server/shared/routes";
import { CHAT_AUTHOR, CHAT_LANGUAGE, CHAT_MESSAGE_KIND, CHAT_SENTENCE, type ChatDTO, type ChatMessageDTO } from "@server/listing/chat/chat.types";
import { CHAT_COPY } from "./chat-copy";
import { MessageList } from "./MessageList";
import { chatSource } from "./chatSource";
import { CHAT_STATUS, useChat } from "./useChat";
import { useChatSwitch } from "./useChatSwitch";

/** What the product page already knows, for the header and the summary panel; the chat itself never carries a value. */
export interface ChatSummary {
  name: string;
  thumbnail: string | null;
  /** Paise; null until one is set. */
  price: number | null;
  archived: boolean;
}

interface Props {
  orgId: string;
  /** Null on the new-product chat: no draft exists until the first change (R1). */
  productId: string | null;
  team: boolean;
  initial: ChatDTO | null;
  summary: ChatSummary | null;
  /** Home's setup list sent the shop here; Switch to form carries it so the form returns there too. */
  returnFrom?: string | null;
  /** The shop portal's "?" key; the team passes none. */
  help?: PortalNavKey;
}

/** The first message of a product that does not exist yet: the chat writes it when the draft is made, and says the same. */
const FIRST: ChatMessageDTO = {
  id: "first",
  createdAt: new Date(0).toISOString(),
  author: { kind: CHAT_AUTHOR.CHAT, name: null, mine: false },
  kind: CHAT_MESSAGE_KIND.CHAT_SENTENCE,
  text: null,
  sentence: CHAT_SENTENCE.OPENED_NEW,
  facts: [],
  setKind: null,
};

function Opening() {
  return (
    <div role="status" aria-busy="true" className="space-y-3">
      <Skeleton className="h-12 w-3/4 rounded-card" />
      <Skeleton className="h-12 w-1/2 rounded-card" />
      <Skeleton className="h-12 w-2/3 rounded-card" />
    </div>
  );
}

function ArchivedLine({ productId, team }: { productId: string; team: boolean }) {
  const { restoreForShop, setProductArchived, isLoading } = useProducts();
  return (
    <div role="status" className="flex flex-col gap-3 rounded-card border border-warning/40 bg-warning/10 p-4 text-small text-foreground sm:flex-row sm:items-center sm:justify-between">
      <span>{CHAT_COPY.archived}</span>
      <Button type="button" variant="outline" pending={isLoading} onClick={() => void (team ? restoreForShop(productId) : setProductArchived(productId, false))}>
        {CHAT_COPY.restore}
      </Button>
    </div>
  );
}

function SummaryPanel({ summary, left }: { summary: ChatSummary | null; left: number }) {
  if (!summary) return null;
  return (
    <aside aria-label={CHAT_COPY.summary} className="hidden lg:col-span-4 lg:block">
      <div className="sticky top-pagebar space-y-3 rounded-card border border-border bg-card p-4">
        {summary.thumbnail && <Image src={summary.thumbnail} alt="" width={320} height={320} sizes="320px" className="aspect-square w-full rounded-field object-cover" />}
        <p className="break-words text-title font-semibold">{summary.name.trim() || CHAT_COPY.untitled}</p>
        {summary.price !== null && summary.price > 0 && <p className="text-body">{formatCurrency(summary.price)}</p>}
        <p className="text-small text-muted-foreground">{CHAT_COPY.summaryLeft(left)}</p>
      </div>
    </aside>
  );
}

/**
 * The chat frame (listing-chat C1): header with Switch to form, the line under it, the messages with paging, and the states
 * round them. Cards, the photo sheet and typed reading are the next units' (U5, U6); this is the second face on the same product (D10).
 */
export function ChatScreen({ orgId, productId, team, initial, summary, returnFrom = null, help }: Props) {
  const source = useMemo(() => (productId ? chatSource(orgId, productId, team) : null), [orgId, productId, team]);
  const { chat, status, earlier, newSinceId, loadEarlier, retryOpen } = useChat(source, initial);
  const questions = chat?.questions ?? [];
  const toForm = useChatSwitch({ orgId, productId, team, questions, returnFrom });
  const base = team ? ROUTES.admin.products : ROUTES.org.products(orgId);

  const onSale = chat?.product.onSale ?? false;
  const title = productId ? (chat?.product.name ?? summary?.name ?? "").trim() || CHAT_COPY.untitled : CHAT_COPY.newTitle;
  const messages = chat?.messages ?? (productId ? [] : [FIRST]);

  const header = (
    <PageHeader
      help={help}
      breadcrumb={{ href: base, label: CHAT_COPY.breadcrumbParent }}
      title={title}
      actions={
        <Button type="button" variant="outline" size="sm" onClick={toForm}>
          <Icon name="edit" size="sm" />
          {CHAT_COPY.switchToForm}
        </Button>
      }
    />
  );

  if (status === CHAT_STATUS.GONE) {
    return (
      <PageShell width="narrow">
        <EmptyState title={CHAT_COPY.removed} description="" action={{ label: CHAT_COPY.backToDrafts, href: team ? ROUTES.admin.products : ROUTES.org.draftProducts(orgId) }} />
      </PageShell>
    );
  }

  return (
    <PageShell width="wide" className="space-y-4">
      {header}
      {!productId && !team && <CarryOnNotice />}
      <div className="lg:grid lg:grid-cols-12 lg:gap-6">
        <div className="mx-auto w-full max-w-2xl space-y-4 lg:col-span-8">
          <p className="flex items-center gap-2 text-small text-muted-foreground">
            <StatusBadge tone={onSale ? "success" : "info"}>{onSale ? CHAT_COPY.onSaleLine : CHAT_COPY.draftLine}</StatusBadge>
          </p>
          {productId && summary?.archived && <ArchivedLine productId={productId} team={team} />}
          {status === CHAT_STATUS.OPENING && <Opening />}
          {status === CHAT_STATUS.FAILED && (
            <div className="space-y-3">
              <ErrorState description={CHAT_COPY.openFailed} onRetry={() => void retryOpen()} />
              <Button type="button" variant="outline" className="min-h-10" onClick={toForm}>
                {CHAT_COPY.switchToForm}
              </Button>
            </div>
          )}
          {status === CHAT_STATUS.READY && (
            <>
              <MessageList
                messages={messages}
                context={{ language: chat?.language ?? CHAT_LANGUAGE.EN, onSale, questions }}
                nothingOpen={!!chat && chat.questions.length === 0 && !chat.noType}
                hasMore={chat?.hasMore ?? false}
                earlier={earlier}
                newSinceId={newSinceId}
                onLoadEarlier={() => void loadEarlier()}
              />
              {!productId && (
                <Button asChild variant="outline" className="min-h-10">
                  <Link href={ROUTES.org.newProductForm(orgId, returnFrom ?? undefined)} prefetch={false}>
                    <Icon name="photo" size="sm" />
                    {CHAT_COPY.addPhotos}
                  </Link>
                </Button>
              )}
            </>
          )}
        </div>
        <SummaryPanel summary={summary} left={chat?.product.missing.length ?? 0} />
      </div>
    </PageShell>
  );
}
