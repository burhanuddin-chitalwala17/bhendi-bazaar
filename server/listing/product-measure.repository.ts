import { prisma } from "@server/shared/prisma";
import { quietDraftWrites } from "@server/shared/quiet-writes";

import type { DraftSavedRow, MadeAs, MadeOnSaleMeasure, QuestionShare, SwitchedTo } from "./product-measure.types";

/**
 * The one writer of `ProductMeasure` (Invariant 5; listing-drafts D14). Every write is one statement, run in the quiet
 * scope so it clears no cached read, and each field a command sets once is kept by `COALESCE` or a `WHERE`, so a replayed
 * save cannot move what already happened.
 */
export const productMeasureRepository = {
  /**
   * A draft made or autosaved: the row is made at the first; seconds are added, and "qualified" is stamped once, when
   * the draft holds a photograph and one more field, read in the same statement so it needs no second round trip.
   */
  async saved(m: DraftSavedRow, now: Date): Promise<void> {
    await quietDraftWrites(m.productId, () => prisma.$executeRaw`
      INSERT INTO "ProductMeasure" ("productId", "orgId", "madeAs", "startedAt", "qualifiedAt", "activeSeconds", "answeredByCopy")
      SELECT ${m.productId}::text, ${m.orgId}::text, ${m.madeAs}::"MeasureMadeAs", ${now}::timestamptz,
        CASE WHEN EXISTS (SELECT 1 FROM "ProductMedia" WHERE "productId" = ${m.productId} AND "kind" = 'IMAGE')
          AND (EXISTS (SELECT 1 FROM "Product" p WHERE p."id" = ${m.productId}
                 AND (p."name" IS NOT NULL OR p."description" IS NOT NULL OR p."price" IS NOT NULL OR p."categoryId" IS NOT NULL OR p."weight" IS NOT NULL))
               OR EXISTS (SELECT 1 FROM "ProductStock" WHERE "productId" = ${m.productId}))
        THEN ${now}::timestamptz END,
        ${m.activeSeconds ?? 0}::int, ${m.answeredByCopy ?? null}::int
      ON CONFLICT ("productId") DO UPDATE SET
        "activeSeconds" = "ProductMeasure"."activeSeconds" + EXCLUDED."activeSeconds",
        "qualifiedAt" = COALESCE("ProductMeasure"."qualifiedAt", EXCLUDED."qualifiedAt")`);
  },

  /** Put on sale, once: the first call wins, so a replay changes nothing. */
  async putOnSale(productId: string, orgId: string, share: QuestionShare, now: Date): Promise<void> {
    await quietDraftWrites(productId, () => prisma.$executeRaw`
      INSERT INTO "ProductMeasure" ("productId", "orgId", "madeAs", "startedAt", "putOnSaleAt", "questionsAsked", "answeredByShop")
      VALUES (${productId}::text, ${orgId}::text, 'FORM'::"MeasureMadeAs", ${now}::timestamptz, ${now}::timestamptz, ${share.questionsAsked}::int, ${share.answeredByProduct}::int)
      ON CONFLICT ("productId") DO UPDATE SET
        "putOnSaleAt" = EXCLUDED."putOnSaleAt",
        "questionsAsked" = EXCLUDED."questionsAsked",
        "answeredByShop" = GREATEST(EXCLUDED."answeredByShop" - COALESCE("ProductMeasure"."answeredByCopy", 0), 0),
        "answeredByCopy" = COALESCE("ProductMeasure"."answeredByCopy", 0)
      WHERE "ProductMeasure"."putOnSaleAt" IS NULL`);
  },

  /** A suggestion was asked for (D16.5): the flags only ever turn on, and the wait is added. A product with no row is left, as the outcome is. */
  async suggested(productId: string, orgId: string, m: { applied: boolean; waitMs: number }): Promise<void> {
    await quietDraftWrites(productId, () => prisma.$executeRaw`
      UPDATE "ProductMeasure" SET "suggestionAsked" = true, "suggestionApplied" = "suggestionApplied" OR ${m.applied}::boolean,
        "assistantWaitMs" = "assistantWaitMs" + ${m.waitMs}::int
      WHERE "productId" = ${productId} AND "orgId" = ${orgId}`);
  },

  /** Kept, edited and cleared, counted once: the first call wins (D17). */
  async suggestionOutcome(productId: string, orgId: string, counts: { kept: number; edited: number; cleared: number }, now: Date): Promise<void> {
    await quietDraftWrites(productId, () => prisma.$executeRaw`
      UPDATE "ProductMeasure" SET "suggestedKept" = ${counts.kept}::int, "suggestedEdited" = ${counts.edited}::int,
        "suggestedCleared" = ${counts.cleared}::int, "suggestionOutcomeAt" = ${now}::timestamptz
      WHERE "productId" = ${productId} AND "orgId" = ${orgId} AND "suggestionOutcomeAt" IS NULL`);
  },

  /** A draft removed: the record stays with the moment it went (Q3). */
  async removed(productId: string, orgId: string, now: Date): Promise<void> {
    await quietDraftWrites(productId, () => prisma.$executeRaw`
      INSERT INTO "ProductMeasure" ("productId", "orgId", "madeAs", "startedAt", "removedAt")
      VALUES (${productId}::text, ${orgId}::text, 'FORM'::"MeasureMadeAs", ${now}::timestamptz, ${now}::timestamptz)
      ON CONFLICT ("productId") DO UPDATE SET "removedAt" = COALESCE("ProductMeasure"."removedAt", EXCLUDED."removedAt")`);
  },

  /** Products made on sale by a road with no draft; a product that already has a row keeps it. */
  async madeOnSale(orgId: string, madeAs: MadeAs, items: readonly MadeOnSaleMeasure[]): Promise<void> {
    if (items.length === 0) return;
    await quietDraftWrites("measure", () => prisma.productMeasure.createMany({
      data: items.map((item) => ({ productId: item.productId, orgId, madeAs, startedAt: item.putOnSaleAt, putOnSaleAt: item.putOnSaleAt })),
      skipDuplicates: true,
    }));
  },

  /**
   * A switch between the chat and the form (listing-chat D11): the count and the question open at it, in one statement, so two
   * switches at once both count. The list stops at 50 entries; the counts do not. A product with no row is left, as the outcome is.
   */
  async switched(productId: string, orgId: string, to: SwitchedTo, question: string | null): Promise<void> {
    const toForm = to === "FORM" ? 1 : 0;
    await quietDraftWrites(productId, () => prisma.$executeRaw`
      UPDATE "ProductMeasure" SET "switchesToForm" = "switchesToForm" + ${toForm}::int, "switchesToChat" = "switchesToChat" + ${1 - toForm}::int,
        "switchQuestions" = CASE WHEN jsonb_array_length("switchQuestions") < 50
          THEN "switchQuestions" || jsonb_build_array(${question}::text) ELSE "switchQuestions" END
      WHERE "productId" = ${productId} AND "orgId" = ${orgId}`);
  },

  async madeAs(productIds: readonly string[]): Promise<Map<string, MadeAs>> {
    if (productIds.length === 0) return new Map();
    const rows = await prisma.productMeasure.findMany({ where: { productId: { in: [...productIds] } }, select: { productId: true, madeAs: true } });
    return new Map(rows.map((r) => [r.productId, r.madeAs]));
  },
};
