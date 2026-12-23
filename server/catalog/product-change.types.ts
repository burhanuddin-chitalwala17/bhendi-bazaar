import type { ProductFlag } from "@server/catalog/product.flags";
import type { ProductMediaInput } from "@server/catalog/media";
import type { Origin } from "@server/listing/listing-facts";

/** The origins the chat decided for answers it read or copied; server-only, never a field of any request (listing-chat D5). */
export type AnswerOrigins = Readonly<Partial<Record<string, Origin>>>;

/**
 * What one save of a product's own fields needs of the product as it stands (listing-chat D3): read once, so the caller
 * can check a set against it and keep what it replaced, and the save can rebuild the whole form a product on sale takes.
 * Server-side only; money is paise and weight kilograms, as stored.
 */
export interface ProductChangeBasis {
  id: string;
  orgId: string;
  onSale: boolean;
  archived: boolean;
  version: number;
  name: string | null;
  description: string | null;
  keyFeatures: string[];
  categoryId: string | null;
  productType: string | null;
  kind: string | null;
  price: number | null;
  mrpPaise: number | null;
  /** The product's own running markdown; always null for a draft. */
  markdownPaise: number | null;
  weight: number | null;
  facts: Record<string, unknown>;
  measurements: Record<string, unknown>;
  stock: Array<{ orgAddressId: string; quantity: number }>;
  // What a product on sale's whole-form save sends back unchanged.
  tags: string[];
  flags: ProductFlag[];
  media: ProductMediaInput[];
  sku: string | null;
  barcode: string | null;
  currency: string;
  lowStockThreshold: number;
  familyId: string | null;
  brandId: string | null;
}

/**
 * One change to a product, from the chat's set or its undo (listing-chat D3, D7). Only what is named is written. `facts` and
 * `measurements` are the product's **whole** own answers to write, with `answerOrigins` the server's word on which the chat
 * read or copied; they are never a request's fields.
 */
export interface ProductChange {
  /** The version the caller holds; the save is a compare-and-set on it. */
  seenVersion: number;
  fields?: { name?: string; description?: string; keyFeatures?: string[]; categoryId?: string | null };
  /** Rupees. What buyers pay; `null` clears a draft's. */
  price?: number | null;
  /** Rupees. The printed maximum; `null` clears a draft's. */
  mrp?: number | null;
  /** Kilograms. */
  weightKg?: number | null;
  /** The rows to change; `null` takes a row away (Undo of a first count). A draft keeps its other rows; a product on sale compares each against `seenQuantity`. */
  stock?: Array<{ orgAddressId: string; quantity: number | null; seenQuantity?: number }>;
  /** The answers to change, merged into the product's own; `null` takes one back (it is then filled from its level, or left unanswered). */
  facts?: Record<string, string | number | boolean | null>;
  measurements?: Record<string, number | null>;
  /** The server's word on which of the changed answers the chat read or copied; the rest are the product's own. */
  answerOrigins?: AnswerOrigins;
}
