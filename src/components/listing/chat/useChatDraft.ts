"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { ProductsApiClient } from "@/components/product/console/productsApiClient";
import { ROUTES } from "@server/shared/routes";
import type { ProductMediaInput } from "@server/catalog/media";
import { chatSource, chatWriter, type ChatSource, type ChatWriter } from "./chatSource";

/**
 * The product the chat is about, and the moment it comes to exist (listing-chat D10, R1): no draft is made until the first
 * change, which here is a photo or a typed name; then the address is replaced without a navigation. The one version this
 * screen holds is kept here, so a draft save and a saved set never claim different ones.
 */
export function useChatDraft(args: { orgId: string; team: boolean; initialId: string | null; initialVersion: number | null; reason: () => string }) {
  const { orgId, team, reason } = args;
  const [productId, setProductId] = useState<string | null>(args.initialId);
  const versionRef = useRef(args.initialVersion ?? 0);
  const idRef = useRef(args.initialId);
  idRef.current = productId;
  const api = useMemo(() => new ProductsApiClient(orgId, team), [orgId, team]);
  const making = useRef<Promise<string> | null>(null);

  const source: ChatSource | null = useMemo(() => (productId ? chatSource(orgId, productId, team) : null), [orgId, productId, team]);
  const writer: ChatWriter | null = useMemo(() => (productId ? chatWriter(orgId, productId, team, reason) : null), [orgId, productId, team, reason]);

  /** The draft's id, made from `fields` when there is none (one request even if two changes race). */
  const ensure = useCallback(
    async (fields: { media?: ProductMediaInput[]; name?: string; tags?: string[] }): Promise<string> => {
      if (idRef.current) return idRef.current;
      making.current ??= api
        .createDraft({ ...fields, draftStep: "photos" })
        .then((saved) => {
          versionRef.current = saved.version;
          idRef.current = saved.id;
          setProductId(saved.id);
          if (typeof window !== "undefined") window.history.replaceState(window.history.state, "", ROUTES.org.productChat(orgId, saved.id));
          return saved.id;
        })
        .finally(() => void (making.current = null));
      return making.current;
    },
    [api, orgId],
  );

  /** Photos that landed, kept on the draft as its gallery: made with the first, a save on the version held with the rest. */
  const keepMedia = useCallback(
    async (media: ProductMediaInput[]) => {
      if (!idRef.current) {
        await ensure({ media });
        return;
      }
      const saved = await api.saveDraft(idRef.current, { media, seenVersion: versionRef.current });
      versionRef.current = saved.version;
    },
    [api, ensure],
  );
  return { productId, idNow: () => idRef.current, versionRef, source, writer, ensure, keepMedia, api };
}
export type ChatDraft = ReturnType<typeof useChatDraft>;
