/** Words for "Where it will sell" and its sheet (sale-preview ux.md copy deck, P3 and P4; ADR-0067). */

export const SELL_PLACES_COPY = {
  title: "Where it will sell",
  store: "Bhendi-Bazaar.Com",
  always: "Always",
  ready: "Ready",
  checking: "Checking…",
  needs: (facts: string, more: number) => `Needs ${facts}${more > 0 ? ` +${more} more` : ""}`,
  noCategory: (marketplace: string) => `No ${marketplace} category for this kind of product yet`,
  family: "Lists with its family",
  madeInHub: (marketplace: string) => `Made in ${marketplace} Seller Hub`,
  feedIncluded: (feed: string) => `${feed}: included, as your shop's setting says`,
  feedNotIn: (feed: string, why: string) => `Not in ${feed}'s feed: ${why}`,
  feedGap: {
    not_sold: "its category isn't sold there",
    no_photo: "no photo",
    no_description: "no description",
    no_category: "no category",
  },
  feedsFollow: "Feeds follow your shop's setting. Change it in Channels.",
  goToChannels: "Go to Channels",
  unread: (marketplace: string) => `${marketplace}: couldn't check just now`,
  tryAgain: "Try again",
  reconnect: (marketplace: string) => `${marketplace} needs reconnecting`,
  connectLine: "Sell on Amazon too? Connect it in Channels.",
  connect: "Connect",
  loadFailed: "Couldn't check where it will sell. Try again.",
  listLabel: "Marketplaces and feeds",
  tickLabel: (marketplace: string) => `Sell on ${marketplace}`,
  and: " and ",
} as const;

/** The can't-tick sheet (P4). */
export const CANT_TICK_COPY = {
  needsTitle: (marketplace: string) => `${marketplace} needs more first`,
  needsBody: (marketplace: string, facts: string) => `${marketplace} needs ${facts} before it can be ticked.`,
  more: (n: number) => `+${n} more`,
  answerInChat: "Answer in chat",
  openListing: "Open its listing",
  hubTitle: (marketplace: string) => `${marketplace} products are made elsewhere`,
  hubBody: (marketplace: string) => `${marketplace} products are made in ${marketplace} Seller Hub. Once it's there, Read again links it here.`,
  openHub: "Open Seller Hub",
  noCategoryTitle: (marketplace: string) => `No ${marketplace} category yet`,
  noCategoryBody: (marketplace: string) => `${marketplace} has no category for this kind of product yet. Ask us to add one — we'll tell you when it's ready.`,
  askMessage: (marketplace: string, product: string) => `Hello Bhendi Bazaar, please add a ${marketplace} category for this kind of product: ${product}.`,
  familyTitle: (marketplace: string) => `${marketplace} lists a family together`,
  familyBody: (marketplace: string) => `${marketplace} lists a family together. Put it on sale here, then put the family on ${marketplace} from its page.`,
  feedTitle: "Feeds follow your shop's setting",
  close: "Close",
  hubUrl: { flipkart: "https://seller.flipkart.com" } as Readonly<Record<string, string>>,
} as const;

/** The ready card (P1) and the preview (P2). */
export const READY_CARD_COPY = {
  sentence: "That's everything buyers on Bhendi-Bazaar.Com need. Your product is ready.",
  readyLine: "Ready to put on sale",
  priceStock: (price: string, stock: number) => (stock === 0 ? `${price} · 0 in stock — shows as out of stock` : `${price} · ${stock} in stock`),
  unchecked: (n: number) => `${n} ${n === 1 ? "thing" : "things"} we wrote for you ${n === 1 ? "hasn't" : "haven't"} been checked`,
  preview: "Preview",
  putOnSale: "Put on sale",
  putOnSaleTo: (where: string) => `Put on sale · ${where}`,
  whereStore: "Bhendi-Bazaar.Com",
  whereAnd: (name: string) => `Bhendi-Bazaar.Com and ${name}`,
  whereMore: (n: number) => `Bhendi-Bazaar.Com and ${n} more`,
  optional: (marketplace: string, facts: string) => `Optional: ${marketplace} also asks for ${facts}. Answer now, or any time later.`,
  answerNow: "Answer now",
  later: "Later",
  tryAgain: "Try again",
} as const;

export const PREVIEW_COPY = {
  title: "As buyers will see it",
  edit: "Edit",
  backToPreview: "Back to preview",
  showingSaved: "Showing what's saved",
  notSavedYet: "Not saved yet — buyers see the saved version",
  loadFailed: "Couldn't load the preview. Try again.",
  close: "Close",
} as const;
