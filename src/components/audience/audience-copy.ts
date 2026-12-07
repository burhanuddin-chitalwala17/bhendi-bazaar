import { formatCount, formatCurrency, formatDate } from "@/lib/format";
import { CONSENT_SOURCE, CONTACT_SOURCE, type ConsentSource, type ConsentState, type ContactSource } from "@server/audience/consent.types";
import { CONSENT_STATE } from "@server/audience/consent.types";
import type { FirstOfferBlock } from "@server/audience/first-offer.types";
import { AUDIENCE_CHIP, PHONE_CONTACTS, type AudienceChip, type PhoneContactsDTO } from "@server/audience/audience-view.types";

/** The Customers page's words (social-selling/audience ux.md copy deck; consent-core ux.md vocabulary). */
export const AUDIENCE_COPY = {
  title: "Customers",
  tabsLabel: "Customers",
  tabAudience: "Audience",
  tabLists: "Lists",
  tabCampaigns: "Campaigns",
  figures: (whatsapp: number, email: number) => `${formatCount(whatsapp)} can get offers on WhatsApp · ${formatCount(email)} by email`,
  chipsLabel: "Show",
  chips: {
    [AUDIENCE_CHIP.ALL]: "All",
    [AUDIENCE_CHIP.OPTED_IN]: "Opted in",
    [AUDIENCE_CHIP.NOT_YET]: "Not yet",
    [AUDIENCE_CHIP.STOPPED]: "Stopped",
  } satisfies Record<AudienceChip, string>,
  search: "Search by name or last 4 digits",
  listLabel: "Contacts",
  firstUse: "No one can get your offers yet.",
  emptyOptedIn: "No one has agreed yet. They will as they buy and tick the box.",
  emptyChip: "No one here yet.",
  emptySearch: "No one matches that search.",
  loadError: "We couldn't load your contacts.",
  tryAgain: "Try again",
  columns: { name: "Name", phone: "Phone", consent: "Offers", source: "Came from" },
  noName: "No name",
  masked: (last4: string) => `•••• ${last4}`,
  noPhone: "No number",
  removedFromPhone: "Removed from your phone",
  phoneContacts: (line: PhoneContactsDTO) =>
    line.state === PHONE_CONTACTS.ARRIVED
      ? `Your phone's contacts: ${formatCount(line.count)} arrived · Not yet`
      : line.state === PHONE_CONTACTS.ARRIVING
        ? `Your phone's contacts: still arriving${line.count > 0 ? ` · ${formatCount(line.count)} so far` : ""}`
        : "Your phone's contacts weren't shared when you connected.",
} as const;

export const CHANNEL_NAME = { WHATSAPP: "WhatsApp", EMAIL: "Email" } as const;

export const CONSENT_WORD: Record<ConsentState | "NOT_YET", string> = {
  [CONSENT_STATE.OPTED_IN]: "Opted in",
  [CONSENT_STATE.STOPPED]: "Stopped",
  NOT_YET: "Not yet",
};

export const badgeLabel = (channel: keyof typeof CHANNEL_NAME, state: ConsentState | null) => `${CHANNEL_NAME[channel]}: ${CONSENT_WORD[state ?? "NOT_YET"]}`;

export const CONTACT_SOURCE_WORD: Record<ContactSource, string> = {
  [CONTACT_SOURCE.CHAT]: "Chat",
  [CONTACT_SOURCE.ORDER]: "Order",
  [CONTACT_SOURCE.UPLOAD]: "File",
  [CONTACT_SOURCE.PHONE_SYNC]: "Your phone",
  [CONTACT_SOURCE.STORE_BUTTON]: "Get offers button",
};

/** consent-core ux.md "The vocabulary": what Not yet and Stopped mean, on tap. */
const NOT_YET_MEANS = "Hasn't agreed to offers. You can reply when they message you.";
const stoppedMeans = (on: string | null) => `Asked to stop${on ? ` on ${on}` : ""}. Only they can opt back in.`;

/** A WhatsApp chat's buyer in the inbox details panel (inbox-whatsapp journey 5; inbox-core Q30); `on` is the day the state began. */
export function chatConsentLine(state: ConsentState | null, on: string | null): string {
  if (state === CONSENT_STATE.OPTED_IN) return `Agreed to offers${on ? ` · ${on}` : ""}`;
  return state === CONSENT_STATE.STOPPED ? stoppedMeans(on) : NOT_YET_MEANS;
}

/** A contact's page (ux.md journey 5; consent-core ux.md History). */
export const CONTACT_COPY = {
  back: "Customers",
  phone: "Phone",
  show: "Show",
  viewsRecorded: "Views are recorded.",
  showFailed: "We couldn't show the number. Try again.",
  channels: "Offers",
  history: "History",
  historyEmpty: "No consent yet. They're Not yet on every channel.",
  showAll: "Show all",
  orderUpdates: "Order updates still reach them.",
  notYetMeans: (channel: string) => `${channel}: ${NOT_YET_MEANS}`,
  stoppedMeans: (channel: string, on: string | null) => `${channel}: ${stoppedMeans(on)}`,
} as const;

const HISTORY_SOURCE: Record<ConsentSource, (change: "OPT_IN" | "STOP") => string> = {
  [CONSENT_SOURCE.CHAT_KEYWORD]: (c) => (c === "STOP" ? "replied STOP" : "replied YES"),
  [CONSENT_SOURCE.CHECKOUT_BOX]: () => "checkout box",
  [CONSENT_SOURCE.FILE_UPLOAD]: () => "from file",
  [CONSENT_SOURCE.STORE_BUTTON]: () => "Get offers button",
  [CONSENT_SOURCE.FIRST_OFFER]: (c) => (c === "STOP" ? "first offer · tapped Stop" : "first offer · tapped Yes"),
  [CONSENT_SOURCE.EMAIL_LINK]: (c) => (c === "STOP" ? "unsubscribed by email" : "email link"),
};

export const historySource = (source: ConsentSource, change: "OPT_IN" | "STOP") => HISTORY_SOURCE[source](change);
export const historyChange = (change: "OPT_IN" | "STOP") => (change === "STOP" ? CONSENT_WORD.STOPPED : CONSENT_WORD.OPTED_IN);

/** Lists (ux.md journey 4, copy deck; Q29-Q31 for the words building added). */
export const LISTS_COPY = {
  newList: "New list",
  newFromThese: "New list from these",
  addToList: "Add to list",
  saveList: "Save list",
  saving: "Saving…",
  cancel: "Cancel",
  name: "Name",
  namePlaceholder: "Eid buyers",
  boughtFrom: "Bought from",
  anyCategory: "Any category",
  wishlisted: "Wishlisted",
  orderedWithin: "Ordered in the last",
  anyTime: "Any time",
  fromFile: "From file",
  anyFile: "Any file",
  days: (n: number) => `${formatCount(n)} days`,
  orderedInLast: (n: number) => `Ordered in the last ${formatCount(n)} days`,
  optedIn: (n: number) => `${formatCount(n)} opted in`,
  optedInOf: (optedIn: number, picked: number) => `${formatCount(optedIn)} opted in of ${formatCount(picked)}`,
  optedInColumn: "Opted in",
  counting: "Counting…",
  countFailed: "We couldn't count this list.",
  onlyOptedIn: "Only people opted in on WhatsApp are counted or sent to.",
  everyoneOptedIn: "Everyone opted in on WhatsApp",
  picked: (n: number) => `Picked · ${formatCount(n)}`,
  selected: "selected",
  selectAll: (n: number) => `Select all ${formatCount(n)}`,
  pickList: "Add to which list?",
  noPickedLists: "No picked lists yet. Use New list from these.",
  empty: "No lists yet.",
  emptyHint: "Make one by filter here, or tick people on Audience.",
  listsLabel: "Lists",
  loadError: "We couldn't load your lists.",
  saveFailed: "We couldn't save the list. Try again.",
} as const;

/** Add from a file (ux.md journey 3 and its state matrix; audience Q32 for the words building added). */
export const IMPORT_COPY = {
  more: "More",
  open: "Add contacts from a file",
  ready: "Pick a CSV or spreadsheet with a phone column.",
  pick: "Pick file",
  reading: "Reading…",
  readFailed: "We couldn't read that file. Save it as .xlsx or .csv and try again.",
  noPhone: "We couldn't find phone numbers. Pick the column that has them.",
  tooMany: "Add up to 5,000 rows at a time.",
  column: { phone: "Phone", name: "Name", email: "Email" },
  noColumn: "None",
  chooseColumn: "Pick a column",
  counts: (total: number, valid: number, skipped: number) =>
    `${formatCount(total)} rows · ${formatCount(valid)} valid · ${formatCount(skipped)} skipped (numbers not valid)`,
  stopped: (n: number) => `${formatCount(n)} asked to stop earlier and stay stopped.`,
  add: (n: number) => `Add ${formatCount(n)}`,
  adding: "Adding…",
  added: (n: number) => `${formatCount(n)} added. Send them a first offer to ask if they'd like your offers.`,
  addFailed: "We couldn't add these contacts. Try again.",
  cancel: "Cancel",
} as const;

/** "about ₹268": a whole-rupee estimate, rounded up in paise so it never reads lower than the charge. */
const aboutRupees = (paise: number) => formatCurrency(paise + ((100 - (paise % 100)) % 100));
const weekday = (day: string) => formatDate(`${day}T12:00:00+05:30`, { weekday: "short" });

/** The Grow card and the first offer (ux.md journeys 2, 7, 8; audience Q34 for the words building added). */
export const GROW_COPY = {
  title: "Grow your list",
  dismiss: "Hide",
  checkout: "Buyers can tick a box at checkout (on for every shop)",
  storeButton: "Get offers on WhatsApp on your shop page",
  storeButtonShown: "Get offers on WhatsApp now shows on your shop page.",
  storeButtonHidden: "Get offers on WhatsApp no longer shows on your shop page.",
  storeButtonFailed: "We couldn't change that. Try again.",
  storeButtonOff: "Get offers on WhatsApp shows on your shop page once WhatsApp is connected",
  offerTo: (n: number) => `Send a first offer to your ${formatCount(n)} phone contacts`,
  newContacts: (n: number) => `${formatCount(n)} new contacts`,
  send: "Send first offer",
  allHad: "Your phone contacts have had their first offer.",
  progress: (sent: number, total: number, yes: number, stop: number) =>
    `First offer · ${formatCount(sent)} of ${formatCount(total)} sent · ${formatCount(yes)} said yes · ${formatCount(stop)} said stop`,
  done: (yes: number, stop: number, noAnswer: number) =>
    `First offer · ${formatCount(yes)} said yes · ${formatCount(stop)} said stop · ${formatCount(noAnswer)} no answer`,
} as const;

export const FIRST_OFFER_UI_COPY = {
  title: "Send first offer",
  close: "Close",
  product: "Product",
  previewLabel: "What they'll see",
  once: "Each contact gets this once. Those who tap Yes join your list; no answer means we won't message them again.",
  cost: (n: number, pricePaise: number, estimatePaise: number) => `${formatCount(n)} × about ${formatCurrency(pricePaise)} · about ${aboutRupees(estimatePaise)}`,
  month: (usedPaise: number, limitPaise: number) => `${formatCurrency(usedPaise)} of ${formatCurrency(limitPaise)} used this month`,
  pace: (doneBy: string) => `Up to 100 a day, so WhatsApp keeps your number's quality high · done by ${weekday(doneBy)}`,
  sendTo: (n: number, estimatePaise: number) => `Send to ${formatCount(n)} · about ${aboutRupees(estimatePaise)}`,
  starting: "Starting…",
  started: "Your first offer is going out.",
  blocked: {
    NOT_CONNECTED: "Connect WhatsApp to send a first offer.",
    LIMIT_NOT_SET: "Set a monthly spending limit before your first offer.",
    NO_TEMPLATE: "Your first-offer message is still with WhatsApp for review.",
    NO_PRODUCT: "Add a product first: the offer names one.",
  } satisfies Record<FirstOfferBlock, string>,
  fix: { NOT_CONNECTED: "Connect WhatsApp", LIMIT_NOT_SET: "Set a limit", NO_TEMPLATE: "See templates", NO_PRODUCT: "Add a product" } satisfies Record<FirstOfferBlock, string>,
} as const;
