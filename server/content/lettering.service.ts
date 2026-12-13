import sharp from "sharp";
import { DomainError, NotFoundError } from "@server/shared/domain-error";
import { productService } from "@server/catalog/product.service";
import { adminOrgService } from "@server/catalog/org.service";
import { storefrontLookService } from "@server/catalog/storefront-look.service";
import { loadPriceContext, resolveProductPrice } from "@server/promotions/price-context";
import { GENERATION_FAILURE, GenerationFailure, TEXT_PURPOSE } from "@server/content/generation/generation.types";
import { generateText, quoteText } from "@server/content/generation/text-generator";
import { letteringCheckPrompt } from "@server/content/generation/prompts";
import { formatRupees } from "@server/content/caption/rules";
import { checkLettering, percentOff } from "@server/content/lettering/rules";
import { placeLettering } from "@server/content/lettering/overlay";
import {
  LETTERING_COPY,
  LETTERING_OUTCOME,
  LETTERING_ROLE,
  type LetteringChipDto,
  type LetteringChoice,
  type LetteringItem,
  type LetteringOutcome,
} from "@server/content/lettering.types";

/**
 * Words on a post picture (ai-images/social-posts D2, R7; Q48): written on the server from the live
 * product, painted by the model, read back and judged; regenerated once, then placed by us exactly.
 */

/** A list of a few words, one per line. */
export const LETTERING_READ_MAX_TOKENS = 256;
/** A read-back needs only the words, not the detail; one tile of the reading model (registry). */
const READ_LONG_EDGE = 768;

interface LiveProduct {
  pricePaise: number;
  effectivePaise: number;
}

async function liveProduct(orgId: string, productId: string): Promise<LiveProduct | null> {
  const [[row], context] = await Promise.all([productService.forListing(orgId, [productId]), loadPriceContext()]);
  if (!row) return null;
  const { pricePaise, offerPricePaise } = resolveProductPrice(row, context);
  return { pricePaise, effectivePaise: Math.min(pricePaise, offerPricePaise) };
}

const offerWords = (product: LiveProduct): string | null => {
  const percent = percentOff(product.pricePaise, product.effectivePaise);
  return percent > 0 ? `${percent}% off` : null;
};

async function shopName(orgId: string): Promise<string> {
  const [org] = await adminOrgService.summariesFor([orgId]);
  return org?.name ?? "";
}

/** What a read-back is: the words a model saw, or null when it could not say. */
export type ReadBack = (picture: Buffer, attempt: number) => Promise<string | null>;

export interface PaintInput {
  words: readonly string[];
  /** A picture with the words painted (attempt 1 or 2), or without any (`plain`). */
  make: (attempt: 1 | 2 | "plain") => Promise<Buffer>;
  read: ReadBack;
  family: () => Promise<string>;
}

export const letteringService = {
  /** Add words' chips for a post's first product (ux journey 2): its price, any offer, the shop's name. */
  async chips(orgId: string, productId: string | null): Promise<LetteringChipDto[]> {
    const chips: LetteringChipDto[] = [];
    const product = productId ? await liveProduct(orgId, productId) : null;
    if (product && productId) {
      chips.push({ role: LETTERING_ROLE.PRICE, productId, text: formatRupees(product.effectivePaise) });
      const offer = offerWords(product);
      if (offer) chips.push({ role: LETTERING_ROLE.OFFER, productId, text: offer });
    }
    const name = await shopName(orgId);
    if (name) chips.push({ role: LETTERING_ROLE.SHOP, productId: null, text: name });
    return chips;
  },

  /** The words for what the shop picked, written now from the live product; only its own words are its typing. */
  async resolve(orgId: string, choices: readonly LetteringChoice[]): Promise<LetteringItem[]> {
    const items: LetteringItem[] = [];
    for (const choice of choices) {
      if (choice.role === LETTERING_ROLE.OWN) {
        items.push({ role: choice.role, text: choice.text.trim() });
      } else if (choice.role === LETTERING_ROLE.SHOP) {
        const name = await shopName(orgId);
        if (!name) throw new NotFoundError("Shop not found");
        items.push({ role: choice.role, text: name });
      } else {
        const product = await liveProduct(orgId, choice.productId);
        if (!product) throw new NotFoundError(LETTERING_COPY.productMissing, { field: "lettering" });
        const text = choice.role === LETTERING_ROLE.PRICE ? formatRupees(product.effectivePaise) : offerWords(product);
        if (!text) throw new DomainError(LETTERING_COPY.noOffer, { field: "lettering" });
        items.push({ role: choice.role, text });
      }
    }
    // The same words twice would be painted twice; asked once is enough.
    return items.filter((item, index) => items.findIndex((other) => other.text === item.text) === index);
  },

  /** One read-back's price: the first model's and the worst of any. Refused when no model can read a picture. */
  async quoteRead(): Promise<{ costPaise: number; worstCostPaise: number }> {
    const quoted = await quoteText(TEXT_PURPOSE.LETTERING_CHECK, letteringCheckPrompt().text, LETTERING_READ_MAX_TOKENS, 1).catch(
      (cause: unknown) => {
        throw new DomainError(LETTERING_COPY.notSetUp, { cause });
      },
    );
    if (!quoted) throw new DomainError(LETTERING_COPY.notSetUp);
    return { costPaise: quoted.first.costPaise, worstCostPaise: quoted.worstCostPaise };
  },

  /** The read-back for one run's picture, on the run's ledger; an unreadable answer reads as nothing seen, a refusal ends the run. */
  readerFor(enhancementId: string, now: Date): ReadBack {
    return async (picture, attempt) => {
      const prompt = letteringCheckPrompt();
      const small = await sharp(picture)
        .resize({ width: READ_LONG_EDGE, height: READ_LONG_EDGE, fit: "inside", withoutEnlargement: true })
        .png()
        .toBuffer();
      try {
        const answer = await generateText(
          {
            purpose: TEXT_PURPOSE.LETTERING_CHECK,
            prompt: prompt.text,
            promptVersion: prompt.version,
            maxOutputTokens: LETTERING_READ_MAX_TOKENS,
            idempotencyKey: `enhancement:${enhancementId}:read:${attempt}`,
            images: [{ bytes: small, mimeType: "image/png" }],
            enhancementId,
          },
          now,
        );
        return answer.text;
      } catch (cause) {
        // A refusal ends the run, as every refusal does (content CLAUDE.md); anything else reads as unseen.
        if (cause instanceof GenerationFailure && cause.kind !== GENERATION_FAILURE.REFUSED) return null;
        throw cause;
      }
    };
  },

  headingFamily: (orgId: string) => storefrontLookService.headingFamily(orgId),

  /**
   * The picture the shop sees (D2): painted and read back true, at most twice; else one painted
   * without words, with the exact words placed over it. A picture whose words were not read back
   * true is never returned.
   */
  async paint(input: PaintInput): Promise<{ picture: Buffer; outcome: LetteringOutcome }> {
    for (const attempt of [1, 2] as const) {
      const picture = await input.make(attempt);
      const seen = await input.read(picture, attempt);
      if (seen !== null && checkLettering(input.words, seen).ok) return { picture, outcome: LETTERING_OUTCOME.PAINTED };
    }
    const plain = await input.make("plain");
    return { picture: await placeLettering(plain, input.words, await input.family()), outcome: LETTERING_OUTCOME.PLACED };
  },
};
