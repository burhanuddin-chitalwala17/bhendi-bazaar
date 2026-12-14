/**
 * A draft made by hand, for release N's tests: the draft create arrives only in listing-drafts U8,
 * so these rows are inserted straight into the disposable database (TRD Test plan).
 */
import type { Prisma } from "@prisma/client";

/** A draft of `orgId` with nothing chosen yet; `overrides` fills in what a test needs it to have. */
export async function makeDraft(orgId: string, overrides: Omit<Prisma.ProductUncheckedCreateInput, "orgId"> = {}) {
  const { prisma } = await import("@server/shared/prisma");
  return prisma.product.create({
    data: { orgId, putOnSaleAt: null, madeAsDraft: true, weight: null, ...overrides },
    select: { id: true },
  });
}
