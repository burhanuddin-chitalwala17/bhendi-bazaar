import { z } from "zod";
import { createGraphClient, type GraphClient } from "./graph-client";

/**
 * The WhatsApp catalogue's Graph calls (whatsapp-catalogue D4, D6): which catalogue the number's
 * account has, making and attaching one, the commerce switches, and `items_batch` with its status.
 */

const OK = z.object({ success: z.boolean() }).passthrough();
const id = z.union([z.string(), z.number()]).transform(String);
const CATALOGUES = z.object({ data: z.array(z.object({ id, name: z.string().optional() }).passthrough()) }).passthrough();
const COUNT = z.object({ product_count: z.number().optional() }).passthrough();
const OWNER = z.object({ owner_business_info: z.object({ id }).passthrough().optional() }).passthrough();
const CREATED = z.object({ id }).passthrough();
const RETAILER_IDS = z
  .object({
    data: z.array(z.object({ retailer_id: z.string().optional() }).passthrough()),
    paging: z.object({ cursors: z.object({ after: z.string().optional() }).passthrough().optional(), next: z.string().optional() }).passthrough().optional(),
  })
  .passthrough();
const HANDLES = z.object({ handles: z.array(z.string()) }).passthrough();
const STATUS = z
  .object({
    data: z.array(
      z
        .object({
          status: z.string(),
          errors: z.array(z.object({ id: z.string().optional(), message: z.string().optional() }).passthrough()).optional(),
        })
        .passthrough(),
    ),
  })
  .passthrough();

/** Our catalogue's name in the shop's Commerce Manager; a retry finds it by this rather than making a second. */
export const OUR_CATALOGUE_NAME = "Bhendi Bazaar · WhatsApp";

export type CatalogueRequest =
  | { method: "UPDATE"; data: Record<string, unknown> & { id: string } }
  | { method: "DELETE"; data: { id: string } };

/** Meta's batch states that are still going; any other is an end. */
const RUNNING = new Set(["in_progress", "dispatched", "started", "pending"]);

export interface BatchStatus {
  /** `failed`: Meta ended the whole batch in error, so no item is known to have gone. */
  state: "running" | "finished" | "failed";
  /** Each refused item by retailer id, with Meta's words (kept to 300 characters by the caller). */
  refused: Array<{ retailerId: string; reason: string }>;
}

export function whatsappCatalogueApi(graph: GraphClient = createGraphClient()) {
  const path = (value: string) => encodeURIComponent(value);
  return {
    /** The catalogues already attached to the number's account. */
    async attached(token: string, businessId: string): Promise<string[]> {
      const { data } = await graph.call(
        { host: "facebook", method: "GET", path: `/${path(businessId)}/product_catalogs`, step: "wa.catalogue-attached", token },
        CATALOGUES,
      );
      return data.data.map((c) => c.id);
    },

    async itemCount(token: string, catalogueId: string): Promise<number> {
      const { data } = await graph.call(
        { host: "facebook", method: "GET", path: `/${path(catalogueId)}`, step: "wa.catalogue-count", token, query: { fields: "product_count" } },
        COUNT,
      );
      return data.product_count ?? 0;
    },

    /** Ours if a lost answer already made it, else a new one in the business that owns the account. */
    async ensureOurs(token: string, businessId: string): Promise<string> {
      const { data: account } = await graph.call(
        { host: "facebook", method: "GET", path: `/${path(businessId)}`, step: "wa.owner-business", token, query: { fields: "owner_business_info" } },
        OWNER,
      );
      const owner = account.owner_business_info?.id;
      if (!owner) throw new Error("WhatsApp account names no owning business");
      const { data: owned } = await graph.call(
        { host: "facebook", method: "GET", path: `/${path(owner)}/owned_product_catalogs`, step: "wa.catalogue-owned", token, query: { fields: "id,name", limit: 100 } },
        CATALOGUES,
      );
      const found = owned.data.find((c) => c.name === OUR_CATALOGUE_NAME);
      if (found) return found.id;
      const { data } = await graph.call(
        { host: "facebook", method: "POST", path: `/${path(owner)}/owned_product_catalogs`, step: "wa.catalogue-create", token, body: { name: OUR_CATALOGUE_NAME } },
        CREATED,
      );
      return data.id;
    },

    /** Repeating it changes nothing, so a lost answer is retried safely. */
    async attach(token: string, businessId: string, catalogueId: string): Promise<void> {
      await graph.call(
        { host: "facebook", method: "POST", path: `/${path(businessId)}/product_catalogs`, step: "wa.catalogue-attach", token, body: { catalog_id: catalogueId }, mayHaveTakenEffect: false },
        OK,
      );
    },

    /** The shop icon and the cart, on (Q5). */
    async turnOn(token: string, phoneId: string): Promise<void> {
      await graph.call(
        {
          host: "facebook",
          method: "POST",
          path: `/${path(phoneId)}/whatsapp_commerce_settings`,
          step: "wa.commerce-on",
          token,
          query: { is_catalog_visible: true, is_cart_enabled: true },
          mayHaveTakenEffect: false,
        },
        OK,
      );
    },

    /** Every retailer id the catalogue holds, ours or not, for the nightly pass (D5). */
    async retailerIds(token: string, catalogueId: string): Promise<string[]> {
      const ids: string[] = [];
      let after: string | undefined;
      for (;;) {
        const { data } = await graph.call(
          {
            host: "facebook",
            method: "GET",
            path: `/${path(catalogueId)}/products`,
            step: "wa.catalogue-items",
            token,
            query: { fields: "retailer_id", limit: 1000, after },
          },
          RETAILER_IDS,
        );
        for (const item of data.data) if (item.retailer_id) ids.push(item.retailer_id);
        after = data.paging?.next ? data.paging.cursors?.after : undefined;
        if (!after || data.data.length === 0) return ids;
      }
    },

    /** Upserts and deletes keyed by retailer id, which Meta applies idempotently: a lost answer is resent safely. */
    async send(token: string, catalogueId: string, requests: readonly CatalogueRequest[]): Promise<string> {
      const { data } = await graph.call(
        {
          host: "facebook",
          method: "POST",
          path: `/${path(catalogueId)}/items_batch`,
          step: "wa.catalogue-batch",
          token,
          body: { item_type: "PRODUCT_ITEM", allow_upsert: true, requests },
          mayHaveTakenEffect: false,
        },
        HANDLES,
      );
      const handle = data.handles[0];
      if (!handle) throw new Error("items_batch answered no handle");
      return handle;
    },

    async status(token: string, catalogueId: string, handle: string): Promise<BatchStatus> {
      const { data } = await graph.call(
        { host: "facebook", method: "GET", path: `/${path(catalogueId)}/check_batch_request_status`, step: "wa.catalogue-batch-status", token, query: { handle } },
        STATUS,
      );
      const entry = data.data[0];
      if (!entry || RUNNING.has(entry.status)) return { state: "running", refused: [] };
      if (entry.status !== "finished") return { state: "failed", refused: [] };
      return { state: "finished", refused: (entry.errors ?? []).flatMap((e) => (e.id ? [{ retailerId: e.id, reason: e.message ?? "" }] : [])) };
    },
  };
}

export type WhatsAppCatalogueApi = ReturnType<typeof whatsappCatalogueApi>;
