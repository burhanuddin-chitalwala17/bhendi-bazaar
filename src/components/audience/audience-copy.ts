import { formatCount } from "@/lib/format";
import { CONSENT_SOURCE, CONTACT_SOURCE, type ConsentSource, type ConsentState, type ContactSource } from "@server/audience/consent.types";
import { CONSENT_STATE } from "@server/audience/consent.types";
import { AUDIENCE_CHIP, PHONE_CONTACTS, type AudienceChip, type PhoneContactsDTO } from "@server/audience/audience-view.types";

/** The Customers page's words (social-selling/audience ux.md copy deck; consent-core ux.md vocabulary). */
export const AUDIENCE_COPY = {
  title: "Customers",
  tabsLabel: "Customers",
  tabAudience: "Audience",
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
  notYetMeans: (channel: string) => `${channel}: Hasn't agreed to offers. You can reply when they message you.`,
  stoppedMeans: (channel: string, on: string | null) => `${channel}: Asked to stop${on ? ` on ${on}` : ""}. Only they can opt back in.`,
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
