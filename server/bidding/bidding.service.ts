/**
 * Opening events, and taking bids.
 *
 * `orgId` is a parameter on every org-facing method and never a field on an input, so
 * a handler physically cannot pass one that arrived in a body — the same discipline
 * `admin.promotion.service.ts` uses.
 *
 * Bid acceptance is deliberately two-layered. The checks here produce a good message;
 * the guarded update in the repository produces the truth. Anything this code decides
 * by reading first is advisory, because the read and the write cannot be one act
 * outside the database (bidding D5).
 */

import { enqueue } from "@server/shared/jobs/jobs.enqueue";
import { ENDING_SOON_BEFORE_MS, endingSoonSpec, outbidSpec } from "@server/shared/jobs/demand-alerts.job";
import { randomBytes } from "node:crypto";
import { prisma } from "@server/shared/prisma";
import { catalogueDirty, catalogueDirtyAt } from "@server/shared/jobs/catalogue-dirty.job";
import { rupeesToPaise } from "@server/shared/money";
import { normalizePhone } from "@server/shared/phone";
import { biddingRepository } from "@server/bidding/bidding.repository";
import { allowedBidRangePaise, biddingPhase } from "@server/bidding/bidding-window";
import {
  ConflictError,
  DomainError,
  ForbiddenError,
  NotFoundError,
} from "@server/shared/domain-error";
import type {
  BidderIdentity,
  OrgBiddingSummary,
  PublicBiddingView,
} from "@server/bidding/bidding.types";
import type { BiddingFormInput } from "@/lib/validation/schemas/bidding.schema";
import { stockService } from "@server/catalog/stock.service";
import { productService } from "@server/catalog/product.service";
import { adminOrgService } from "@server/catalog/org.service";

/**
 * No 0/O/1/I/l: a bidding link gets read aloud and retyped, and an ambiguous
 * character there costs a bidder rather than a developer.
 */
const SLUG_ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";
const SLUG_LENGTH = 10;

function newSlug(): string {
  const bytes = randomBytes(SLUG_LENGTH);
  return Array.from(bytes, (byte) => SLUG_ALPHABET[byte % SLUG_ALPHABET.length]).join("");
}

/** One person behind a bid, as demand-alerts counts bidders: their number, else their email (D4, Q21). */
export const bidderKey = (b: { phone: string | null; email: string | null }): string | null =>
  b.phone ? (normalizePhone(b.phone) ?? b.phone) : (b.email?.trim().toLowerCase() || null);

export class BiddingService {
  async listForOrg(orgId: string): Promise<OrgBiddingSummary[]> {
    return await biddingRepository.listForOrg(orgId, new Date());
  }

  /**
   * The org's products that could be put up for bidding right now.
   *
   * Products already under a live event are excluded rather than shown and refused:
   * the picker is where an org learns what is available, so offering a choice that
   * cannot be taken is a worse answer than a shorter list (spec R7).
   */
  async pickableProducts(orgId: string, search?: string) {
    const [{ products, total }, locked] = await Promise.all([
      productService.listForPicker({ orgId, search, limit: 30 }),
      biddingRepository.lockedProducts(new Date()),
    ]);
    const lockedIds = new Set(locked.map((lock) => lock.productId));
    const available = products.filter((product) => !lockedIds.has(product.id));
    return { products: available, total: total - (products.length - available.length) };
  }

  /**
   * What the creation form needs about the chosen product: the price to set an opening
   * bid against (spec R3), and the options one of which the event must name (spec R1a).
   */
  async productFacts(orgId: string, productId: string) {
    const facts = await productService.listingFacts(productId, orgId);
    if (!facts) throw new NotFoundError("Product not found");
    const stock = await stockService.stockByLocation(productId);
    return {
      id: facts.id,
      name: facts.name,
      pricePaise: facts.price,
      unitsOnHand: stock.reduce((sum, row) => sum + row.quantity, 0),
    };
  }

  /**
   * Open an event.
   *
   * The rupees→paise seam is here rather than in the schema, for the reason
   * `admin.promotion.service.ts` gives: the same schema validates on both sides and a
   * transform would run twice (ADR-0004).
   */
  async create(
    input: BiddingFormInput,
    orgId: string,
    createdById: string
  ): Promise<{ id: string; slug: string }> {
    const facts = await this.productFacts(orgId, input.productId);

    const quickBidsPaise = [...new Set(input.quickBids.map(rupeesToPaise))].sort(
      (a, b) => a - b
    );
    const maxIncreasePaise = rupeesToPaise(input.maxIncrease);
    if (maxIncreasePaise < Math.min(...quickBidsPaise)) {
      throw new DomainError(
        "The most someone may add cannot be less than your smallest quick-bid button",
        { field: "maxIncrease" }
      );
    }

    try {
      return await prisma.$transaction(async (tx) => {
        // Lock this product's stock before deciding anything, so that a checkout
        // reserving the last unit right now either finishes first — and is seen by the
        // count below — or waits behind us and then finds the event already open. The
        // order path takes the same lock when it reserves, which is what makes the two
        // decisions serial rather than merely close together.
        await stockService.lockAll(input.productId, tx);

        const stock = await stockService.stockByLocation(input.productId, tx);
        const unitsOnHand = stock.reduce((sum, row) => sum + row.quantity, 0);
        if (unitsOnHand < 1) {
          throw new DomainError(
            "There is nothing in stock to auction. Add stock at a location first.",
            { field: "productId" }
          );
        }

        // The WhatsApp catalogue lists a held item as out of stock, from its start and again from its end (whatsapp-catalogue D3).
        await catalogueDirty(tx, [orgId]);
        await catalogueDirtyAt(tx, orgId, input.startAt);
        await catalogueDirtyAt(tx, orgId, input.endAt);
        const created = await biddingRepository.create(
          {
            orgId,
            productId: input.productId,
            createdById,
            startAt: input.startAt,
            endAt: input.endAt,
            startingBidPaise: rupeesToPaise(input.startingBid),
            maxIncreasePaise,
            quickBidsPaise,
            slug: newSlug(),
            // Snapshotted, so repricing the product later cannot rewrite what this
            // event says the item was worth when it opened (spec R4).
            referencePricePaise: facts.pricePaise,
          },
          tx
        );
        // Not a schedule anything rests on (ADR-0023): the alert re-reads the event when it runs (demand-alerts D1).
        const due = new Date(input.endAt.getTime() - ENDING_SOON_BEFORE_MS);
        if (due > new Date()) await enqueue(tx, endingSoonSpec, { eventId: created.id, endAt: input.endAt.toISOString() }, { startAfter: due });
        return created;
      });
    } catch (error) {
      // The partial unique index is what actually arbitrates two simultaneous
      // creations; the picker's filtering is only a courtesy (spec R7).
      if (isUniqueViolation(error)) {
        throw new ConflictError("This product is already up for bidding", {
          field: "productId",
        });
      }
      throw error;
    }
  }


  /**
   * Call it off. Guarded on OPEN in the repository, so a cancellation cannot land on
   * an event the platform has already settled (spec R11).
   */
  async cancel(id: string, orgId: string): Promise<void> {
    const cancelled = await biddingRepository.cancel(id, orgId);
    if (!cancelled) {
      throw new ConflictError(
        "This event is no longer open, so it cannot be cancelled"
      );
    }
    await catalogueDirty(prisma, [orgId]);
  }

  /** What the public page renders — amounts and counts, never a bidder (spec R16). */
  async publicView(slug: string): Promise<PublicBiddingView> {
    const now = new Date();
    const row = await biddingRepository.findBySlug(slug);
    if (!row) throw new NotFoundError("This bidding link does not exist");

    const range = allowedBidRangePaise(row);
    return {
      id: row.id,
      slug: row.slug,
      phase: biddingPhase(row, now),
      startAt: row.startAt,
      endAt: row.endAt,
      startingBidPaise: row.startingBidPaise,
      maxIncreasePaise: row.maxIncreasePaise,
      quickBidsPaise: row.quickBidsPaise,
      highestBidPaise: row.highestBidPaise,
      bidCount: row.bidCount,
      minBidPaise: range.min,
      maxBidPaise: range.max,
      soldAmountPaise: row.soldAmountPaise,
      // Travels with the page so the countdown runs against the platform's clock and
      // not the visitor's device (bidding D17, spec R17).
      serverNow: now,
      product: {
        id: row.product.id,
        slug: row.product.slug,
        name: row.product.name,
        thumbnail: row.product.thumbnail,
        referencePricePaise: row.referencePricePaise,
      },
    };
  }

  /**
   * Place a bid.
   *
   * Everything before the transaction exists to produce a message a bidder can act on.
   * The transaction is what decides: its guard carries the clock and the price
   * together, so a bid that loses a race or arrives after the end is refused by the
   * database rather than by a check that happened to run first (spec R24/R26).
   */
  async placeBid(params: {
    slug: string;
    /** Rupees, as the bidder typed them. Converted once, here (ADR-0004). */
    amount: number;
    expectedHighestBidPaise: number | null;
    bidder: BidderIdentity;
  }): Promise<PublicBiddingView> {
    const now = new Date();
    const amountPaise = rupeesToPaise(params.amount);
    const row = await biddingRepository.findBySlug(params.slug);
    if (!row) throw new NotFoundError("This bidding link does not exist");

    const phase = biddingPhase(row, now);
    if (phase === "SCHEDULED") {
      throw new DomainError("Bidding has not opened yet");
    }
    if (phase !== "LIVE") {
      throw new ConflictError("Bidding has closed on this item");
    }

    if (params.bidder.kind === "user") {
      const ownsTheItem = await adminOrgService.isMember(params.bidder.userId, row.orgId);
      if (ownsTheItem) {
        throw new ForbiddenError("You cannot bid on your own organisation's item");
      }
    }

    if (params.expectedHighestBidPaise !== row.highestBidPaise) {
      throw new ConflictError(this.movedMessage(), {
        field: "amount",
      });
    }

    const range = allowedBidRangePaise(row);
    if (amountPaise < range.min || amountPaise > range.max) {
      throw new DomainError(this.rangeMessage(row), { field: "amount" });
    }

    const bidId = await prisma.$transaction(async (tx) => {
      const accepted = await biddingRepository.acceptBid(
        { eventId: row.id, amountPaise, now },
        tx
      );
      if (!accepted) return null;
      const bid = await biddingRepository.insertBid(
        { eventId: row.id, amountPaise, bidder: params.bidder },
        tx
      );
      // Only a bid that took someone's lead tells anyone (demand-alerts D1).
      const outbid = row.highestBidPaise !== null ? await biddingRepository.leaderBefore(row.id, bid.id, tx) : null;
      if (outbid) await enqueue(tx, outbidSpec, { eventId: row.id, bidId: bid.id, outbidBidId: outbid.id });
      return bid.id;
    });

    if (bidId === null) {
      const fresh = await biddingRepository.findBySlug(params.slug);
      throw new ConflictError(
        fresh && biddingPhase(fresh, new Date()) === "LIVE"
          ? this.movedMessage()
          : "Bidding has closed on this item",
        { field: "amount" }
      );
    }

    void this.notifyOutbid(row.id, bidId, params.slug);
    return await this.publicView(params.slug);
  }

  /**
   * What demand-alerts reads of an auction: its shop, product, close, whether it still takes bids, and who bid. The
   * bidders' reach leaves bidding only to be matched to the shop's own contacts (bidding R16 holds: no view shows it).
   */
  async alertFacts(eventId: string, now = new Date()) {
    const event = await biddingRepository.alertFacts(eventId);
    if (!event) return null;
    const ladder = await biddingRepository.ladder(eventId);
    return {
      orgId: event.orgId,
      productId: event.productId,
      slug: event.slug,
      endAt: event.endAt,
      live: biddingPhase(event, now) === "LIVE",
      highestBidPaise: event.highestBidPaise,
      bids: ladder.map((b) => ({ id: b.id, amountPaise: b.amountPaise, phone: b.bidderPhone, email: b.bidderEmail })),
    };
  }

  /** Which product each auction sells: the activity sheet's names and the orders an auction alert led to (demand-alerts Q20). */
  async productsOfEvents(eventIds: string[]): Promise<Map<string, string>> {
    return new Map((await biddingRepository.productIdsOf(eventIds)).map((e) => [e.id, e.productId]));
  }

  /** The shop's bidders as people (an account, else a guest's number or email) and their reach: "Alerts to buyers" (demand-alerts D4). */
  async bidderReach(orgId: string): Promise<{ people: number; phones: string[]; emails: string[] }> {
    const bids = await biddingRepository.biddersOfOrg(orgId);
    const people = new Set(bids.map((b) => bidderKey(b) ?? ""));
    people.delete("");
    return {
      people: people.size,
      phones: [...new Set(bids.map((b) => (b.phone ? normalizePhone(b.phone) : null)).filter((p): p is string => p !== null))],
      emails: [...new Set(bids.map((b) => b.email?.trim().toLowerCase()).filter((e): e is string => !!e))],
    };
  }

  /**
   * Messages here name no amounts, deliberately.
   *
   * Money is formatted in exactly one place and it is client-side (`src/lib/format.ts`,
   * Invariant 3) — a rupee string built on the server is both a second formatter and a
   * second `/100`. The page already has the current price and the admissible range in
   * the view it was rendered with, so it can say the numbers better than an error
   * string can, and a rejected bidder reloads to a fresh price (spec R24).
   */
  private movedMessage(): string {
    return "Someone bid before you. Reload to see the current price and bid again.";
  }

  private rangeMessage(row: { highestBidPaise: number | null }): string {
    return row.highestBidPaise === null
      ? "The opening bid is fixed — bid exactly that to start it off."
      : "That amount is outside what one bid may add. Reload and try again.";
  }

  /**
   * Tell whoever just lost the lead. Fire-and-forget with the same reasoning as the
   * purchase confirmation at `order.service.ts:100`: a mail failure must never unwind
   * an accepted bid. A previous leader who gave no email is simply skipped, which is
   * the cost the bid form disclosed to them (spec R28, R22a).
   */
  private async notifyOutbid(eventId: string, newBidId: string, slug: string) {
    try {
      const previous = await biddingRepository.leaderBefore(eventId, newBidId);
      if (!previous?.bidderEmail) return;
      const view = await this.publicView(slug);
      const { emailService } = await import("@server/notifications/email.service");
      await emailService.sendOutbidEmail(previous.bidderEmail, {
        bidderName: previous.bidderName,
        productName: view.product.name,
        theirBidPaise: previous.amountPaise,
        currentBidPaise: view.highestBidPaise ?? previous.amountPaise,
        endAt: view.endAt,
        slug,
      });
    } catch (error) {
      console.error("Failed to send outbid email:", error);
      // A mail failure must not unwind an accepted bid (spec R28).
    }
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === "P2002"
  );
}

export const biddingService = new BiddingService();
