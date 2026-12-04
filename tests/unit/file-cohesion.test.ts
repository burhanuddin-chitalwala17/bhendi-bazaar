/**
 * A file's reasons to change are recorded, and gaining one is a decision ([ADR-0036]).
 *
 * This replaces a line-count budget, which measured the wrong thing. The problem was never
 * that `server/checkout/order.service.ts` is long — it is that it reaches into **six other
 * domains**, so six unrelated feature areas each have a reason to edit it. That is why it took
 * 26 commits in three months. A 200-line file with the same reach would be the same problem.
 *
 * The moment of drift is precise and catchable: **it is the import.** When a feature adds
 * `import … from "@server/bidding/…"` to a checkout file, that file has just acquired a new
 * reason to change, and it happens in one line that looks harmless in review. This gate fires
 * exactly there, on every file, at any size.
 *
 * The threshold comes from the tree rather than from taste: 445 files reach no other domain,
 * 168 reach one, 12 reach two, and five reach more. Two is where the codebase already lives.
 *
 * What to do when it fires:
 *   - Does this file's *one* responsibility need the new area? Usually not — the call belongs
 *     in the domain that owns the concept, and this file should ask it a question instead.
 *   - If it genuinely does, record it here with the reason. That is the thought, made visible.
 *
 * Change-coupling, 2026-09-23, for context on what the reach costs: `order.service.ts`,
 * `order.types.ts`, `order.repository.ts`, `order.schemas.ts` and `useCheckoutPayment.ts`
 * change together in 71–100% of the commits that touch any of them.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const ROOT = resolve(__dirname, "../..");

/** Above this, a file must name the areas it reaches and why. */
const FREE_REACH = 2;

/**
 * Files that reach further, with the exact set pinned. The set matters more than the count:
 * a recorded file gaining one more domain must still stop and justify it.
 *
 * Only exceptions belong here. A file within the free limit needs no entry even when its reach
 * is interesting — `server/checkout/sale-gates.ts` reaches two by design, and says so in its
 * own header, which is the better home for that.
 */
const RECORDED: Record<string, { domains: string[]; why: string }> = {
  "server/inbox/inbox-details.service.ts": {
    domains: ["audience", "cart", "catalog", "channels", "checkout"],
    why:
      "The thread's details panel (inbox-core Q28, Q30, Q31) shows what other domains know of the person: the chat's products " +
      "(catalog), their orders (checkout, by number and by the orders the chat's checkout links became, from cart) and their offers state (audience), asked only where the source sends templates " +
      "(channels). Each is one public read; the panel composes them and decides nothing.",
  },
  "server/inbox/inbox-view.types.ts": {
    domains: ["audience", "channels", "checkout"],
    why:
      "What the inbox's screens read carries other domains' DTOs as they are (inbox-core Q28, Q30): a source's actions " +
      "and notes (channels), a buyer's orders (checkout) and their offers state (audience). Type-only, so no call crosses.",
  },
  "src/data-access-layer/org/campaigns.dal.ts": {
    domains: ["audience", "campaigns", "catalog"],
    why:
      "The Campaigns pages' reads (whatsapp-campaigns unit 3): the shop's lists to pick from are audience's, and " +
      "\"Stopped by Farida\" names a member, which catalog's org service holds. Each is one public read; a DAL composes " +
      "what one page shows.",
  },
  "server/notifications/order-update-plug.ts": {
    domains: ["audience", "campaigns", "catalog", "checkout"],
    why:
      "An order update on WhatsApp (notification-hub/order-updates D3): the buyer's contact is audience's, the send " +
      "goes through campaigns' one door, and the starter's blanks are the order's code (checkout) and the shop's name " +
      "(catalog). Each is one public read; the decision of what to send stays here.",
  },
  "src/app/api/org/[orgId]/audience/imports/route.ts": {
    domains: ["audience", "catalog", "subscriptions"],
    why:
      "Reads the shop's file with catalog's bulk `parseSheet` (the one hardened sheet reader, bulk-catalog-upload Q1) and hands audience " +
      "plain rows; subscriptions is the route's Social selling lock. Audience itself imports no catalog code (audience D3).",
  },
  "src/app/api/org/[orgId]/audience/imports/preview/route.ts": {
    domains: ["audience", "catalog", "subscriptions"],
    why:
      "Reads the shop's file with catalog's bulk `parseSheet` (the one hardened sheet reader, bulk-catalog-upload Q1) and hands audience " +
      "plain rows; subscriptions is the route's Social selling lock. Audience itself imports no catalog code (audience D3).",
  },
  "server/audience/first-offer.service.ts": {
    domains: ["campaigns", "catalog", "channels"],
    why:
      "A shop's first offer (audience D5, Q33): every send goes through campaigns' one door and is priced by its " +
      "template and spend; the offer names one of the shop's products and its name (catalog), and a run waits while " +
      "WhatsApp is not connected (channels' readiness). Each is one public read; who is offered and when stays here.",
  },
  "server/notifications/audience-rules.ts": {
    domains: ["audience", "bidding", "cart", "identity", "wishlist"],
    why:
      "demand-alerts D2: each audience rule names people through the domain that knows them (wishlist's savers, " +
      "identity's account reach, bidding's bidders) and audience matches them to the shop's opted-in contacts. One public read each. " +
      "demand-alerts Q21: the same rules counted shop-wide for the estimate, which adds cart's holders.",
  },
  "server/notifications/alerts-card.service.ts": {
    domains: ["audience", "bidding", "campaigns", "catalog", "channels", "checkout"],
    why:
      "\"Alerts to buyers\" (demand-alerts D4, D6, Q19) is one read model of what the alerts did and would cost: campaigns' " +
      "switches, spend and rate, channels' connection, checkout's paid orders and audience's contact reach to match them, " +
      "and the product an alert was about (catalog, bidding). One public read each; nothing here writes outside the hub.",
  },
  "server/notifications/demand-alert-messages.ts": {
    domains: ["bidding", "campaigns", "cart", "catalog", "promotions"],
    why:
      "Each alert re-reads the fact it told of at send, from the domain that owns it, and names campaigns' template language: one table of the four alerts' words is easier to check against ux.md than five files (demand-alerts R7).",
  },
  "server/notifications/demand-alerts.service.ts": {
    domains: ["bidding", "campaigns", "cart", "catalog", "inbox", "promotions", "wishlist"],
    why:
      "demand-alerts D1: each trigger re-reads its fact from its owner when it runs (a product's price and stock, an offer, " +
      "a cart, an auction) and prices through the one resolver (ADR-0018). One public read each; emitters import nothing. " +
      "Unit 2: campaigns answers the shop's switches and hours (D3, D4); inbox tells the askers in their chat (Q12).",
  },
  "src/components/social/post-ai-tools.tsx": {
    domains: ["content", "social", "subscriptions"],
    why:
      "Make a picture is Improve with AI's window (content) opened from a post (social) and locked behind Image " +
      "enhancement (subscriptions), as every Improve entry is (ai-images/social-posts Q56). Each is one import of that " +
      "domain's component or constant; the state stays in the hooks beside it.",
  },
  "src/data-access-layer/channels.dal.ts": {
    domains: ["automations", "campaigns", "catalog", "channels"],
    why:
      "The Channels page's one read: channels draws the cards, catalog the store's path, and WhatsApp's checklist " +
      "ticks come from the domains that own them, campaigns' spending limit and automations' auto-replies " +
      "(connect-whatsapp Q32); channels may not import campaigns, which imports it. Each is one public read.",
  },
  "server/channels/bulk-publish.service.ts": {
    domains: ["catalog", "content", "listing"],
    why:
      "The bulk page counts what keeps a product off a channel, and each reason has its owner: catalog's photos and " +
      "description, content's photo rule for the channel, listing's readiness (bulk-publish D1, Q5); one read each, judged nowhere here.",
  },
  "server/channels/whatsapp-catalogue/catalogue-sync.service.ts": {
    domains: ["bidding", "catalog", "promotions"],
    why:
      "A catalogue item is the product page's answer, so its sync asks the three owners of that answer: catalog's live " +
      "products, promotions' one price resolver (ADR-0018) and bidding's hold (whatsapp-catalogue D1, D4); computing any of them here would be a second price.",
  },
  "server/notifications/still-open.registry.ts": {
    domains: ["campaigns", "channels", "inbox", "social"],
    why:
      "Every hub kind's \"does this still need the shop?\" lives in one place (notifications-core Q10), answered by the " +
      "domain that emits it: inbox for waiting chats, social for Status posts due, channels for connections needing " +
      "reconnect, campaigns for the spending limit (hub-marketing Q5). Each is one batched read on that domain's service; a new emitting domain adds one line here.",
  },
  "server/automations/comment-automation.service.ts": {
    domains: ["cart", "catalog", "channels", "inbox", "social"],
    why:
      "Comment-to-DM is the orchestration the TRD names (comment-automations D4): social says which post a comment " +
      "is under, catalog which products are still sold, cart makes their checkout links, channels says whose account " +
      "it is and when the platform's reply window shuts, and inbox sends. Each is one public read or command.",
  },
  "server/inbox/inbox-template.service.ts": {
    domains: ["audience", "campaigns", "catalog", "channels"],
    why:
      "A template from a thread (inbox-whatsapp D3, Q13): audience names the buyer's contact, campaigns admits, prices and " +
      "sends it, catalog gives the shop's name for its blank, channels says the platform takes templates.",
  },
  "src/components/inbox/inbox-copy.ts": {
    domains: ["campaigns", "channels", "inbox"],
    why: "The bubble words why a send did not go: a platform's error (channels) or, for a template, campaigns' skip or hold reason (inbox-whatsapp Q13).",
  },
  "server/inbox/inbox-send.service.ts": {
    domains: ["campaigns", "catalog", "channels"],
    why:
      "Sending is the inbox's (inbox-core D6): catalog says a picture is the shop's, channels carries the call, and " +
      "campaigns' Messaging settings hold how long a member's reply pauses automatic replies (enquiry-autoreplies Q5, Q7), " +
      "read once per send.",
  },
  "server/automations/product-answer.service.ts": {
    domains: ["audience", "bidding", "cart", "catalog", "inbox", "promotions", "social"],
    why:
      "A product answer is the card the TRD names (product-answers D1, D3): social says which post a story or share is, " +
      "catalog which products and sizes are sold, promotions prices them (ADR-0018), bidding says which are held (ADR-0023), " +
      "cart makes the Buy link and inbox remembers what the chat is about. Each is one public read or command. " +
      "Audience keeps the back-in-stock request the out-of-stock card offers (D5), one command.",
  },
  "server/automations/auto-reply.service.ts": {
    domains: ["campaigns", "catalog", "channels", "inbox", "subscriptions"],
    why:
      "Automatic replies are the orchestration the TRD names (enquiry-autoreplies D2-D7): channels says whose account " +
      "it is and sets the profile's starter questions, inbox what the chat holds and sends, catalog's Shop details are the " +
      "answers' source (Q3), campaigns' Messaging settings hold the hours, the delay and the pause (Q7), and subscriptions " +
      "says whether the shop still holds Social selling before its profile offers answers. Each is one public read or command.",
  },
  "server/content/caption.service.ts": {
    domains: ["catalog", "listing", "payouts", "promotions"],
    why:
      "A caption is made from facts four domains hold by definition (ai-images/social-posts D3–D5): catalog the " +
      "product and shop name, listing which fact is the material, promotions the one effective price, and payouts " +
      "the credit a model call is paid from. Each is a read or a named credit command; none gains a reason to change.",
  },
  "server/audience/audience-intake.service.ts": {
    domains: ["catalog", "channels", "inbox"],
    why:
      "A chat keyword becomes consent where three answers meet by definition (consent-core D3, Q5): channels says " +
      "which shop a fact's connection is, catalog gives that shop's name and code for the keyword and the reply, " +
      "and inbox sends the one confirming reply and says whether a phone contact has a thread (Q1). Each is a read " +
      "or a named send of its owner's service; none gains a reason to change.",
  },
  "src/app/(org)/org/[orgId]/layout.tsx": {
    domains: ["analytics", "catalog", "inbox", "notifications"],
    why:
      "The org portal's chrome: who is signed in and which shops (catalog), and the counts every page carries, parcels to pack (analytics), the Needs you bell (notifications-core D3) and the Inbox's chats needing the shop (inbox-core R4). Each is one guarded read of its owner's service.",
  },
  "src/data-access-layer/org/inbox.dal.ts": {
    domains: ["catalog", "inbox", "requests"],
    why:
      "The inbox's pages: the chats (inbox), who replied by first name (catalog's members, inbox-core R3) and the open requests a chat can be shared with support for (requests, D9). Each is one read of its owner's service.",
  },
  "src/data-access-layer/org/readiness-fix.dal.ts": {
    domains: ["catalog", "channels", "listing"],
    why:
      "A read for one page, where three answers meet by definition (readiness-fix R2, Q6): listing " +
      "says which products a channel would refuse for want of a fact and what may answer it, catalog " +
      "supplies each product's name and photo, and channels the marketplace's own word as evidence. " +
      "A DAL composes reads; no write happens here, so none of the three gains a reason to change.",
  },
  "server/checkout/payment-confirmed.ts": {
    domains: ["notifications", "payouts"],
    why:
      "Where two domains meet by definition: once the money is real the ledger records what " +
      "each org earned, and notifications is told the receipt and each shop's confirmation " +
      "(order-updates D1). It exists so those are not reasons for `order.service.ts` to change, " +
      "which took that file from eight domains to two. Nothing here may throw: the gateway " +
      "already has the money.",
  },
  "server/checkout/cancel-give-back.ts": {
    domains: ["payments", "payouts", "promotions"],
    why:
      "The money a parcel cancel gives back, as one seam (order-fulfilment D12–D14, D16): the offer " +
      "budget and coupon (promotions), the refund owed (payments) and the shop's fee (payouts). " +
      "Split, a second cancel path could run some give-backs and not others. Narrowed from a " +
      "five-domain `parcel-moved.ts` at review; the owner accepted this entry 2026-11-01 (decisions Q37).",
  },
  "server/payouts/ledger.service.ts": {
    domains: ["catalog", "checkout", "promotions"],
    why:
      "Settlement is inherently the cross-domain sum: what was ordered (checkout), the category " +
      "and commercial terms that set the rate (catalog), and the promotion behind an attribution " +
      "(promotions). `checkout` is new here and is an improvement — it replaced `ledger.repository` " +
      "reaching into `checkout/order.repository`, which was the same coupling one layer lower and " +
      "past the service that owns the rules. The durable fix is for checkout to *push* a settlement " +
      "view rather than payouts pulling four ways, which is an events change, not a rename.",
  },
  "src/domain/admin.ts": {
    domains: ["analytics", "cart", "catalog", "checkout", "identity"],
    why:
      "A barrel of admin-console DTOs, so it re-exports a shape from every domain the console " +
      "shows. It holds no logic, which is why the reach is harmless here — but it is also why " +
      "each of those shapes would be better imported from its own domain at the call site.",
  },
  "src/data-access-layer/org/social-home.dal.ts": {
    domains: ["automations", "campaigns", "channels", "inbox", "social"],
    why: "Home's social selling card asks each owning domain for its one figure (social-home D1, R6); composing them is the DAL's job, since no domain may read the others.",
  },
  "src/components/social/social-home-view.ts": {
    domains: ["channels", "inbox", "social"],
    why: "The Home card's order and doors (social-home D2, R2): each line opens its owner's screen, filtered by that owner's own constants, so the card names the connections, the inbox and posts it points into.",
  },
  "src/data-access-layer/org/home.dal.ts": {
    domains: ["analytics", "catalog", "channels", "content", "listing"],
    why:
      "Home's one job is to ask each area whether it needs the shop (own-store onboarding D7): parcels " +
      "to pack and selling low stock from analytics, setup and team edits from catalog, a connection from " +
      "channels, photo proposals from content, a channel's new requirement from listing (listing-model Q22). " +
      "Each is one service call that fails alone.",
  },
  "src/data-access-layer/products.dal.ts": {
    domains: ["bidding", "catalog", "promotions"],
    why:
      "A product as a buyer sees it is a catalog row plus an effective price (ADR-0018) plus a " +
      "bidding suspension (ADR-0023). Both extra reaches are mandated seams, not shortcuts.",
  },
  "src/data-access-layer/admin/products.dal.ts": {
    domains: ["catalog", "listing", "promotions", "wishlist"],
    why: "The admin product list: catalogue products, listing type resolution for the form, promotions for the effective price (ADR-0018). Each a service call.",
  },
  "src/app/api/checkout/promotions/quote/route.ts": {
    domains: ["catalog", "checkout", "promotions"],
    why:
      "Quotes a basket's discount before checkout: it needs the catalogue's prices, the " +
      "promotion engine and checkout's totals. A thin handler over three services rather than " +
      "logic of its own.",
  },
  "server/catalog/admin.product.service.ts": {
    domains: ["bidding", "listing", "promotions"],
    why: "The catalogue admin reads: bidding lock for an auctioned product, listing's type resolution for the form, promotions for offer targeting. Each is a single call to that domain's public surface.",
  },
};

function sourceFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir)) {
      const p = join(dir, entry);
      if (statSync(p).isDirectory()) {
        if (entry !== "node_modules" && entry !== "migrations") walk(p);
      } else if (/\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p) && !p.endsWith(".d.ts")) {
        out.push(p);
      }
    }
  };
  ["src", "server", "prisma"].forEach((d) => walk(join(ROOT, d)));
  return out;
}

/**
 * The other domains a file reaches into. Its own domain is not a reason to change, and
 * `shared` is the kernel every domain may use (ADR-0033 D4).
 */
function reach(file: string): string[] {
  const rel = relative(ROOT, file);
  const own = rel.startsWith("server/") ? rel.split("/")[1] : null;
  const found = new Set<string>();
  // Static `from "@server/x"` AND dynamic `import("@server/x")`. A deferred import is still a
  // reason to change — it was invisible here until 2026-09-24, which hid two of
  // `order.service.ts`'s six domains behind `await import(...)`.
  const source = readFileSync(file, "utf8");
  for (const m of source.matchAll(/(?:from\s*"|import\(\s*")@server\/([a-z-]+)/g)) {
    const domain = m[1];
    if (domain !== own && domain !== "shared") found.add(domain);
  }
  return [...found].sort();
}

const reaches = new Map(sourceFiles().map((f) => [relative(ROOT, f), reach(f)]));

describe("a file's reasons to change are a decision, not a drift", () => {
  it("the scan reaches the tree it claims to measure", () => {
    expect(reaches.size).toBeGreaterThan(300);
    expect([...reaches.values()].filter((r) => r.length > 0).length).toBeGreaterThan(50);
  });

  it(`no file reaches more than ${FREE_REACH} other domains without saying why`, () => {
    const offenders = [...reaches.entries()]
      .filter(([f, r]) => r.length > FREE_REACH && !(f in RECORDED))
      .map(([f, r]) => `${f} -> ${r.join(", ")}`);

    expect(
      offenders,
      "This file now has more reasons to change than the codebase allows without a decision. " +
        "Ask whether its one responsibility needs the new area — usually the call belongs in the " +
        "domain that owns the concept, and this file should ask it a question instead. If it " +
        "genuinely belongs, record it in RECORDED with the reason:\n" +
        offenders.map((o) => `    ${o}`).join("\n"),
    ).toEqual([]);
  });

  it("a recorded file has not quietly gained another domain", () => {
    // The set is pinned, not just the count: already being coupled is not licence to couple more.
    const widened: string[] = [];
    for (const [file, { domains }] of Object.entries(RECORDED)) {
      const now = reaches.get(file);
      if (!now) continue;
      const added = now.filter((d) => !domains.includes(d));
      if (added.length) widened.push(`${file} gained: ${added.join(", ")}`);
    }
    expect(
      widened,
      "A file that is already coupled may not become more so without the same decision:\n" +
        widened.map((w) => `    ${w}`).join("\n"),
    ).toEqual([]);
  });

  it("a recorded set that has shrunk is narrowed here", () => {
    const stale: string[] = [];
    for (const [file, { domains }] of Object.entries(RECORDED)) {
      const now = reaches.get(file);
      if (!now) { stale.push(`${file} no longer exists`); continue; }
      const gone = domains.filter((d) => !now.includes(d));
      if (gone.length) stale.push(`${file} no longer reaches: ${gone.join(", ")}`);
    }
    expect(
      stale,
      "Decoupled — narrow the record so the ratchet tightens:\n" + stale.map((s) => `    ${s}`).join("\n"),
    ).toEqual([]);
  });

  it("every recorded file explains itself", () => {
    const vague = Object.entries(RECORDED).filter(([, v]) => v.why.trim().length < 60);
    expect(
      vague.map(([f]) => f),
      "The reason is the entire point of the record. A sentence that could describe any file is not one.",
    ).toEqual([]);
  });
});
