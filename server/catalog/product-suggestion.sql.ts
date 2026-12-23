import { Prisma } from "@prisma/client";
import type { SuggestionFill, SuggestionField } from "@server/catalog/suggestion-marks.types";

/**
 * The one statement that applies a suggestion to a draft (ai-listing-assist D15): each offered field is set only
 * where the locked row still has it empty, the marks of those it filled are added, and which it filled comes back.
 * It never names `version` (product-form Q35's exemption, as marketplace fills) and no column but the four.
 * Null when nothing usable is offered. Pure, so the guard is testable without a database.
 */
export function applySuggestionSql(id: string, orgId: string, writingId: string, fill: SuggestionFill): Prisma.Sql | null {
  const parts: Array<{ field: SuggestionField; empty: Prisma.Sql; value: Prisma.Sql }> = [];
  const text = (field: "name" | "description", value: string | undefined) => {
    if (value?.trim()) parts.push({ field, empty: Prisma.sql`(old.${Prisma.raw(`"${field}"`)} IS NULL OR btrim(old.${Prisma.raw(`"${field}"`)}) = '')`, value: Prisma.sql`${value.trim()}` });
  };
  text("name", fill.name);
  text("description", fill.description);
  if (fill.keyFeatures?.length) parts.push({ field: "keyFeatures", empty: Prisma.sql`cardinality(old."keyFeatures") = 0`, value: Prisma.sql`${fill.keyFeatures}::text[]` });
  if (fill.categoryId) parts.push({ field: "categoryId", empty: Prisma.sql`old."categoryId" IS NULL`, value: Prisma.sql`${fill.categoryId}` });
  if (parts.length === 0) return null;

  const set = Prisma.join(parts.map((p) => Prisma.sql`${Prisma.raw(`"${p.field}"`)} = CASE WHEN ${p.empty} THEN ${p.value} ELSE old.${Prisma.raw(`"${p.field}"`)} END`));
  const marks = Prisma.join(parts.map((p) => Prisma.sql`CASE WHEN ${p.empty} THEN jsonb_build_object(${p.field}::text, ${writingId}::text) ELSE '{}'::jsonb END`), " || ");
  const filled = Prisma.join(parts.map((p) => Prisma.sql`${p.empty} AS ${Prisma.raw(`"${p.field}"`)}`));
  return Prisma.sql`
    UPDATE "Product" AS p SET ${set}, "suggestionMarks" = old."suggestionMarks" || ${marks}
    FROM (SELECT * FROM "Product" WHERE id = ${id} AND "orgId" = ${orgId} AND "putOnSaleAt" IS NULL FOR UPDATE) AS old
    WHERE p.id = old.id
    RETURNING ${filled}`;
}
