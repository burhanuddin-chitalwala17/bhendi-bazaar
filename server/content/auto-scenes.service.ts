import { productService } from "@server/catalog/product.service";
import { STYLED_ASPECT, STYLED_FACE, type EnhancementDto } from "@server/content/enhancement.types";
import { styledService } from "@server/content/styled.service";
import { DomainError, NotFoundError } from "@server/shared/domain-error";

/**
 * The two descriptions an auto picture is made from, by product type: a rule table, so the shop is never asked. A type not
 * listed gets the default pair. No faces: a picture of a person is the shop's own choice in Improve with AI.
 */
const BRIEFS_BY_TYPE: Record<string, readonly [string, string]> = {
  bag: ["On a café table, morning light", "Held in hand against a plain wall"],
  fragrance: ["On a marble counter, soft window light", "On a dressing table beside a folded silk scarf"],
  jewellery: ["On a marble counter, soft window light", "On a velvet tray, warm light"],
  "prayer-mat": ["Laid out on a clean floor, soft daylight", "Folded on a wooden bench by a window"],
  "islamic-wear": ["Hanging on a wooden hanger against a plain wall", "Folded on a bed with white linen"],
  trousers: ["Folded on a bed with white linen", "Hanging on a wooden hanger against a plain wall"],
};
const DEFAULT_BRIEFS: readonly [string, string] = ["On a café table, morning light", "Folded on a bed with white linen"];

export function briefsFor(productType: string | null | undefined): readonly [string, string] {
  return (productType && BRIEFS_BY_TYPE[productType]) || DEFAULT_BRIEFS;
}

/** The brief's ceiling (the styled tool's own limit, STYLED_BRIEF_MAX). */
const BRIEF_MAX = 300;

/**
 * The setting, then what the reading found the product to be, so the model draws this product and not a guess from one photo
 * (a rida worn on a person was redrawn as a sari). Trimmed feature by feature to fit; the setting always survives.
 */
export function briefWith(setting: string, product: { name: string | null; keyFeatures: readonly string[] }): string {
  const name = product.name?.trim();
  if (!name) return setting;
  let brief = `${setting}. The product is: ${name}. Keep it the same garment and cut, not a different kind of product.`;
  const room = (text: string) => brief.length + text.length <= BRIEF_MAX;
  const features = product.keyFeatures.map((f) => f.trim()).filter(Boolean);
  if (features.length > 0 && room(" Details: ")) {
    brief += " Details:";
    for (const feature of features) {
      const piece = ` ${feature};`;
      if (!room(piece)) break;
      brief += piece;
    }
    brief = brief.replace(/;$/, ".").replace(/ Details:$/, "");
  }
  return brief.length <= BRIEF_MAX ? brief : setting;
}

/**
 * Two AI pictures of a draft's cover photo, made with no question asked (auto-listing ux.md step 3). Each is an Improve with AI
 * request, so the plan check, the shop's credit, the allowance and the platform's spend caps all apply unchanged.
 */
export const autoScenesService = {
  async start(orgId: string, userId: string | null, productId: string): Promise<{ runs: EnhancementDto[] }> {
    const [basis, summary] = await Promise.all([
      productService.sellBases(orgId, [productId]).then((m) => m.get(productId)),
      productService.batchSummaries(orgId, [productId]).then((m) => m.get(productId)),
    ]);
    if (!basis) throw new NotFoundError("Product not found");
    const product = { name: summary?.name ?? null, keyFeatures: summary?.keyFeatures ?? [] };
    const cover = basis.photoRefs[0];
    if (!cover) return { runs: [] };

    const runs: EnhancementDto[] = [];
    for (const setting of briefsFor(basis.productType)) {
      try {
        const made = await styledService.request(orgId, userId, { sourceRef: cover, brief: briefWith(setting, product), referenceRefs: [], face: STYLED_FACE.PRODUCT_ONLY, aspect: STYLED_ASPECT.SQUARE });
        runs.push(made.enhancement);
      } catch (error) {
        // A refusal is the shop's plan, credit, allowance or the platform's cap: the shop goes on without pictures.
        if (!(error instanceof DomainError)) throw error;
        break;
      }
    }
    return { runs };
  },
};
