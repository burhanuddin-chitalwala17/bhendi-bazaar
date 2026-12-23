import { apiRequest, TRANSFER_TIMEOUT_MS } from "@/lib/api-client";
import { ApiError } from "@/lib/api-error";
import type { DraftSavedDTO, PutOnSaleResult } from "@server/catalog/product-draft.types";
import type { ProductFormInput, ProductDetails } from "./types";
import type { BulkActionResultDTO } from "@server/catalog/product-bulk.types";
import type { BulkProductActionInput, TeamBulkProductActionInput } from "@/lib/validation/schemas/product-bulk.schema";

/** Put on sale's body: the version seen, the team's reason and the marketplaces ticked, each of which the server keeps or drops with a reason (sale-preview D2). */
export interface PutOnSaleRequest {
  seenVersion: number;
  salePrice?: number;
  reason?: string;
  channels?: readonly string[];
  activeSeconds?: number;
}

export class ProductsApiClient {
  /**
   * Which tree this client talks to. An org id means the org portal, whose handlers
   * scope every query to that org; `team` is the Bhendi Bazaar team acting for that
   * shop through the admin routes (product-form D12).
   */
  constructor(
    private readonly orgId?: string,
    private readonly team = false,
  ) {}

  private get baseUrl() {
    return this.orgId && !this.team ? `/api/org/${this.orgId}/products` : "/api/admin/products";
  }

  /**
   * The first change makes the draft (listing-drafts R1). The team makes it under the shop's path, so the shop is
   * never the body's to name, and sends the reason the shop will read.
   */
  createDraft(body: Record<string, unknown>): Promise<DraftSavedDTO> {
    const url = this.team ? `/api/admin/orgs/${this.orgId}/products/drafts` : `${this.baseUrl}/drafts`;
    return apiRequest(url, { method: "POST", body });
  }

  /** An autosave: only the changed fields and the version the device holds (D11). */
  saveDraft(id: string, body: Record<string, unknown>): Promise<DraftSavedDTO> {
    return apiRequest(`${this.baseUrl}/${id}/draft`, { method: "PATCH", body });
  }

  /**
   * Put on sale answers `422` with what is missing, which is a result and not a failure (ux.md S3): it comes back as a
   * value, and every other refusal stays an `ApiError`.
   */
  async putOnSale(id: string, body: PutOnSaleRequest): Promise<PutOnSaleResult> {
    try {
      return await apiRequest<PutOnSaleResult>(`${this.baseUrl}/${id}/put-on-sale`, { method: "POST", body });
    } catch (error) {
      const data = error instanceof ApiError && error.status === 422 ? (error.data as Partial<PutOnSaleResult> | undefined) : undefined;
      if (data?.status === "missing") return data as PutOnSaleResult;
      throw error;
    }
  }

  /** Already removed is success (ux.md S5 Stale): the server answers `removed: false` and the caller treats both alike. */
  removeDraft(id: string): Promise<{ removed: boolean }> {
    return apiRequest(`${this.baseUrl}/${id}/draft`, { method: "DELETE" });
  }

  /** The team restores an archived shop product so it can be edited (product-form D12). */
  restoreForShop(id: string): Promise<void> {
    return apiRequest(`${this.baseUrl}/${id}/restore`, { method: "POST" });
  }

  /**
   * Delete a product outright. Refused, by name, if any record depends on it
   * (ADR-0029) — archiving is the separate act, and `setArchived` is its call.
   */
  deleteProduct(id: string): Promise<void> {
    return apiRequest(`${this.baseUrl}/${id}`, { method: "DELETE" });
  }

  /** Archive a product, or restore it. */
  setArchived(id: string, archived: boolean): Promise<void> {
    return apiRequest(`${this.baseUrl}/${id}/archive`, { method: "PATCH", body: { archived } });
  }

  updateProduct(id: string, data: ProductFormInput): Promise<ProductDetails | null> {
    return apiRequest(`${this.baseUrl}/${id}`, { method: "PATCH", body: data });
  }

  /**
   * A bulk action on selected products (design-system Q29). The shop's portal scopes it to its own
   * products; the team's carries the reason the shop will read.
   */
  bulkEdit(input: BulkProductActionInput): Promise<BulkActionResultDTO> {
    return apiRequest(`/api/org/${this.orgId}/products/bulk-edit`, { method: "POST", body: input, timeoutMs: TRANSFER_TIMEOUT_MS });
  }

  teamBulkEdit(input: TeamBulkProductActionInput): Promise<BulkActionResultDTO> {
    return apiRequest("/api/admin/products/bulk-edit", { method: "POST", body: input, timeoutMs: TRANSFER_TIMEOUT_MS });
  }
}
