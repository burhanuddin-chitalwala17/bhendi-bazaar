import { CHANNEL_LABELS } from "@server/shared/channels";
import { GAP_REASON, type BuildGap } from "@server/listing/field-map.types";
import type { MarketplaceChannel } from "./channel-connection.types";
import type { ListingIssue } from "./platform-listing.types";
import { BRAND_PARTY_ROLE, INHERITED_ANSWER, type InheritedAnswer } from "@server/shared/brand-party";

/**
 * Turning a product into a new marketplace listing (marketplace-publish D7, D8). Pure: the variation
 * theme a family's page takes, and a SKU for a product with none.
 */

const AXIS_WORDS: Record<string, readonly string[]> = {
  colour: ["COLOR"],
  color: ["COLOR"],
  size: ["SIZE"],
  plating: ["METAL", "MATERIAL", "COLOR"],
  capacity: ["SIZE", "VOLUME", "CAPACITY"],
  volume: ["SIZE", "VOLUME"],
  pack: ["NUMBER_OF_ITEMS", "ITEM_PACKAGE_QUANTITY", "SIZE"],
};

/**
 * The theme a family's page varies by (D7): the one Amazon allows whose name holds the family's axis,
 * the single-axis theme first; null when none fits, so the family is refused rather than guessed.
 */
export function pickTheme(axis: readonly string[], themes: readonly string[]): string | null {
  const words = axis.flatMap((a) => AXIS_WORDS[a.toLowerCase()] ?? [a.toUpperCase()]);
  const fits = themes.filter((t) => words.some((w) => t.toUpperCase().includes(w)));
  if (fits.length === 0) return null;
  return [...fits].sort((a, b) => a.split("/").length - b.split("/").length || a.length - b.length)[0];
}

/** A SKU for a product with none (Q7): its own id's tail, which no other product shares. */
export const skuFor = (product: { id: string; sku: string | null }) => product.sku ?? `BB-${product.id.slice(-10).toUpperCase()}`;

interface ComplianceBrand {
  manufacturer: string | null;
  packerOrImporter: string | null;
  parties?: ReadonlyArray<{ role: string; name: string | null; address: string | null; pincode: string | null }>;
}

/**
 * Who makes, packs and imports it, as the lines a marketplace asks (listing-model/attributes D6, Q11): each
 * from its own party, name, address and pincode joined as the value sync joins them; maker and packer fall
 * back to the brand's two lines while it has no party; importer only ever from its own party, so a domestic
 * brand's packer is never declared as its importer.
 */
export function complianceParties(brand: ComplianceBrand | null): { manufacturer: string | null; packer: string | null; importer: string | null } {
  if (!brand) return { manufacturer: null, packer: null, importer: null };
  const line = (role: string) => {
    const p = brand.parties?.find((x) => x.role === role);
    if (!p) return null;
    return [p.name, p.address, p.pincode].map((v) => v?.trim()).filter(Boolean).join(", ") || null;
  };
  return {
    manufacturer: line(BRAND_PARTY_ROLE.MAKER) ?? brand.manufacturer,
    packer: line(BRAND_PARTY_ROLE.PACKER) ?? brand.packerOrImporter,
    importer: line(BRAND_PARTY_ROLE.IMPORTER),
  };
}

/** The compliance a create sends: the product's own answer first, then its brand's, then the shop's country (A4). */
export function complianceFor(
  facts: unknown,
  brand: (ComplianceBrand & { countryOfOrigin: string | null }) | null,
  shopCountry: string | null,
): { countryOfOrigin: string | null; manufacturer: string | null; packer: string | null; importer: string | null } {
  const own = (key: InheritedAnswer): string | null => {
    const entry = (facts as Record<string, { value?: unknown }> | null | undefined)?.[key];
    return typeof entry?.value === "string" && entry.value.trim() !== "" ? entry.value.trim() : null;
  };
  const parties = complianceParties(brand);
  return {
    countryOfOrigin: own(INHERITED_ANSWER.COUNTRY_OF_ORIGIN) ?? brand?.countryOfOrigin ?? shopCountry,
    manufacturer: own(INHERITED_ANSWER.MANUFACTURER) ?? parties.manufacturer,
    packer: own(INHERITED_ANSWER.PACKER) ?? parties.packer,
    importer: own(INHERITED_ANSWER.IMPORTER) ?? parties.importer,
  };
}

/**
 * What the maps could not fill, kept on the listing as warnings so nothing is left out unseen
 * (listing-model/field-maps Q6); a required one Amazon names itself as an error.
 */
export function gapWarnings(gaps: readonly BuildGap[], channel: MarketplaceChannel): ListingIssue[] {
  const label = CHANNEL_LABELS[channel];
  return gaps.map((g) => ({
    code: `gap_${g.reason}`,
    severity: "warning" as const,
    field: null,
    attribute: g.field,
    message: g.reason === GAP_REASON.NO_MATCH
      ? `${label} has no match for "${g.answer}" in ${g.label}, so it was left out.`
      : g.reason === GAP_REASON.DEVELOPER ? `${g.label} needs a question we don't ask yet; it's with our team.`
      : `${g.label} wasn't sent: ${g.reason === GAP_REASON.UNMAPPED ? "we don't fill it yet" : "this product doesn't say"}.`,
  }));
}
