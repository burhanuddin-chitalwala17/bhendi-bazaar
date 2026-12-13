import { formatCount, paiseToDecimal } from "@/lib/format";
import { HELD_REASON, MESSAGE_CATEGORY, SKIP_REASON, type MessageCategory } from "@server/campaigns/campaigns.types";
import { SOCIAL_ERROR } from "@server/channels/conversation-source.types";
import { SOCIAL_PLATFORM_LABELS } from "@server/channels/social/types";
import { INBOX_MESSAGE_KIND, type InboxMessageKind } from "@server/inbox/inbox.types";
import type { InboxPlatform } from "@server/inbox/inbox-view.types";

/** The inbox's words (social-selling inbox-core ux.md, copy deck; ADR-0067). */

export const PLATFORM_NAME: Record<InboxPlatform, string> = SOCIAL_PLATFORM_LABELS;

export const INBOX_COPY = {
  title: "Inbox",
  /** A tab's line above its list (inbox-instagram ux journey 5). */
  tabNote: {
    messagesOff: "Replies from here are off in Instagram",
    showMeHow: "Show me how",
  },
  platformsLabel: "Platforms",
  filtersLabel: "Show",
  filters: { all: "All", needsYou: "Needs you", unread: "Unread", auto: "Answered automatically" },
  searchLabel: "Search by name or handle",
  searchPlaceholder: "Name or handle",
  searchClose: "Close search",
  stillSearching: "Still searching…",
  noMatches: "No one by that name or handle.",
  newPill: (n: number) => `${n} new`,
  rowsNoun: "conversations",
  chipNeedsYou: "Needs you",
  chipAuto: "Auto",
  unreadDot: "Unread",
  emptyNothingTitle: "Messages from Instagram and WhatsApp will appear here",
  emptyNothingBody: "Connect a platform to answer every message from here, like WhatsApp Web: your chats, on one more screen.",
  connect: "Connect",
  emptyConnectedTitle: "No messages yet",
  emptyConnectedBody: (platform: string) => `When someone messages you on ${platform}, it appears here. Only you and your team see these chats.`,
  emptyConnectedBodyHandle: (handle: string) => `When someone messages @${handle}, it appears here. Only you and your team see these chats.`,
  emptyFilter: { "needs-you": "Nothing needs you. 🎉", unread: "All read.", auto: "No automatic answers yet." },
  clearFilter: "Clear filter",
  loadError: "Couldn't load your messages.",
  tryAgain: "Try again",
  settings: "Inbox settings",
  /** product-answers ux.md "Daily strip" and its "need you" list. */
  productStrip: {
    label: "Yesterday's product questions",
    yesterday: "Yesterday",
    questions: (n: number) => `${n} product question${n === 1 ? "" : "s"}`,
    answered: (n: number) => `${n} answered`,
    needYou: (n: number) => `${n} need${n === 1 ? "s" : ""} you`,
    allAnswered: "all answered ✓",
    listTitle: "Product questions that need you",
    listLine: "Yesterday's product questions that weren't answered automatically.",
    listEmpty: "Nothing from yesterday needs you.",
    listError: "Couldn't load these chats.",
    back: "Back to Inbox",
  },
} as const;

/** What a list row or a bubble says for a message with no words of its own. */
export const KIND_NAME: Partial<Record<InboxMessageKind, string>> = {
  [INBOX_MESSAGE_KIND.IMAGE]: "Photo",
  [INBOX_MESSAGE_KIND.VIDEO]: "Video",
  [INBOX_MESSAGE_KIND.AUDIO]: "Voice note",
  [INBOX_MESSAGE_KIND.DOCUMENT]: "Document",
  [INBOX_MESSAGE_KIND.LOCATION]: "Location",
  [INBOX_MESSAGE_KIND.STICKER]: "Sticker",
  [INBOX_MESSAGE_KIND.CART]: "Cart",
  [INBOX_MESSAGE_KIND.TEMPLATE]: "Template",
  [INBOX_MESSAGE_KIND.REACTION]: "Reaction",
  [INBOX_MESSAGE_KIND.EDIT]: "Edited a message",
};

export const THREAD_COPY = {
  back: "Inbox",
  details: "Details",
  fromApp: "From the app",
  automatic: "Automatic",
  yourTeam: "Your team",
  handover: { handover: "Handed to you · buyer tapped Talk to the shop", unanswerable: "Handed to you · a question we couldn't answer" } as Record<string, string>,
  ticks: { SENT: "Sent", DELIVERED: "Delivered", READ: "Read" } as Record<string, string>,
  sending: "Sending",
  held: (seconds: number) => `Sending in ${seconds}`,
  undo: "Undo",
  notSent: "Not sent",
  uncertain: "May not have gone · check in the app",
  tryAgain: "Try again",
  showMore: "Show more",
  showLess: "Show less",
  older: "Earlier messages",
  olderError: "Couldn't load earlier messages.",
  unknown: (label: string | null, app: string) => `${label ?? "A message we can't show"} · open in ${app}`,
  play: "Play voice note",
  pause: "Pause voice note",
  speed: (rate: number) => `${rate}×`,
  speedLabel: "Playback speed",
  lengthUnknown: "–:––",
  cannotPlay: "This voice note can't be played here",
  openMap: "Open map",
  person: "Person",
  platform: "Platform",
  handle: "Handle",
  phone: "Number",
  comment: "A comment on your post",
  detailsClose: "Close",
} as const;

/** Why a reply was not sent, in our words (ux.md "Retryable error", "Terminal error"). */
export function notSentReason(code: string | null, app: string): string {
  switch (code) {
    case SOCIAL_ERROR.UNDELIVERABLE:
      return "The buyer can't receive messages from you.";
    case SOCIAL_ERROR.AUTH:
    case SOCIAL_ERROR.PERMISSION:
      return `${app} is disconnected. Reconnect to reply.`;
    case SOCIAL_ERROR.WINDOW_CLOSED:
      return `${app} closed the chat before it went.`;
    case SOCIAL_ERROR.REFUSED:
      return `${app} refused this message.`;
    case HELD_REASON.LIMIT:
      return "You've reached this month's spending limit.";
    case HELD_REASON.LIMIT_NOT_SET:
      return "Set a monthly spending limit to send templates.";
    case SKIP_REASON.NOT_OPTED_IN:
    case SKIP_REASON.STOPPED:
    case SKIP_REASON.NO_CHANNEL:
      return "This buyer hasn't agreed to marketing messages.";
    case SKIP_REASON.HOW_OFTEN:
      return "This buyer has had as many messages as your settings allow.";
    case SKIP_REASON.NO_TEMPLATE:
      return "This template isn't approved in the buyer's language.";
    default:
      return `${app} didn't answer.`;
  }
}

/** The fix a refused send offers on Messaging settings (inbox-whatsapp ux journey 4), or null when the shop can't mend it. */
export function notSentAction(code: string | null): string | null {
  if (code === HELD_REASON.LIMIT) return "Raise limit";
  if (code === HELD_REASON.LIMIT_NOT_SET) return "Set limit";
  return null;
}

/** The template picker (inbox-whatsapp ux journey 3). */
export const TEMPLATE_COPY = {
  choose: "Choose a template",
  title: "Choose a template",
  description: "A template restarts the chat. WhatsApp charges for each one.",
  loading: "Loading templates…",
  none: "No approved template fits this chat yet.",
  add: "Add one on Messaging settings",
  price: (paise: number, category: MessageCategory) => `about ₹${paiseToDecimal(paise)} · ${category === MESSAGE_CATEGORY.UTILITY ? "utility" : "marketing"}`,
  send: (paise: number) => `Send · ₹${paiseToDecimal(paise)}`,
} as const;

/** A failure Try again can mend: only the platform not answering (Q9). */
export const RETRYABLE_ERRORS: ReadonlySet<string> = new Set([SOCIAL_ERROR.UNAVAILABLE, SOCIAL_ERROR.RATE_LIMITED]);

export const REPLY_COPY = {
  placeholder: "Reply…",
  label: "Your reply",
  send: "Send",
  counter: (n: number, max: number) => `${formatCount(n)} / ${formatCount(max)}`,
  humanAgent: (days: number) => `Only a person can reply now · ${days} ${days === 1 ? "day" : "days"} left`,
  templateOnly: (hours: number) => `Free replies ended ${hours} h ago. Send a template to restart the chat.`,
  shutInstagram: "Instagram allows no replies after 7 days.",
  shut: (app: string) => `${app} allows no reply until the buyer writes again.`,
  openIn: (app: string) => `Open in ${app}`,
  disconnected: (app: string) => `${app} is disconnected. Reconnect to reply.`,
  reconnect: "Reconnect",
  notReady: (app: string) => `Replies to ${app} aren't open here yet.`,
  addPicture: "Add a picture",
  removePicture: "Remove the picture",
  picture: "Picture",
  pickerTitle: "Add a picture",
  pickerDescription: "A photo from your library goes with this reply.",
} as const;

/** The details panel's products and orders (ux "Details panel"; Q28, Q31). */
export const DETAILS_COPY = {
  products: "Products",
  noProducts: "No product named in this chat yet.",
  archived: "Archived",
  orders: "Recent orders",
  noOrders: "No orders from this number or your links yet.",
  noNumber: "Orders from checkout links you send in this chat show here.",
  fromLink: "Paid from your link",
  order: (code: string, date: string) => `${code} · ${date}`,
} as const;

/** The post a comment thread opens with (inbox-instagram ux "Comment thread"; inbox-core Q29). */
export const THREAD_POST_COPY = {
  label: "The post",
  picture: "The post's picture",
  noCaption: "No caption",
  posted: (date: string) => `Posted ${date}`,
  seePost: "See post",
  openOn: (app: string) => `Open on ${app}`,
  notOurs: (app: string) => `A post on ${app}`,
  notOursLine: (app: string) => `Posted from the ${app} app, so it shows there.`,
} as const;

/** A comment thread's platform actions (inbox-instagram ux journeys 2–4, copy deck). */
export const COMMENT_COPY = {
  switchLabel: "Answer",
  public: "Public reply",
  private: "Private DM",
  publicLine: "Everyone can see this reply",
  privateLine: (who: string, app: string) => `Sends one DM to ${who}. ${app} allows one per comment.`,
  reply: "Reply",
  sendDm: "Send DM",
  dmLabel: "Your DM",
  alreadySent: "You've already sent a DM for this comment.",
  closed: "Private replies close 7 days after a comment.",
  answeredByDm: "Answered by DM ›",
  hide: (app: string) => `Hide on ${app}`,
  hiding: "Hiding…",
  hidden: (app: string) => `Hidden on ${app}`,
  unhide: "Unhide",
} as const;

export const PRIVACY_COPY = {
  line: "🔒 Private to your shop",
  firstUse: "Only you and your team see these chats.",
  title: "How your chats stay private",
  close: "Close",
  points: [
    "Only people you add to your shop can open your chats.",
    "No one at Bhendi Bazaar reads them. If you ever ask support for help with a chat, you choose to share it, just that once.",
    "Disconnect any time. Your chats stay in your app as always.",
  ],
  whoOpened: "Who has opened your chats",
  onlyTeam: "Only your team",
  supportOpened: (person: string | null, at: string) => `Support opened ${person ?? "a deleted chat"} · ${at}`,
  sharedWith: (person: string | null, until: string) => `Shared with support: ${person ?? "a chat"} until ${until}`,
  loadError: "Couldn't load who has opened your chats.",
  settingsTab: "Privacy",
} as const;

export const SHARE_COPY = {
  action: "Share with support",
  title: "Share with support",
  description: "Support can open this one chat for 48 hours.",
  pick: "Which request is it for?",
  noRequests: "You have no open request. Raise one from Requests first.",
  toRequests: "Go to Requests",
  share: "Share",
  shared: "Shared with support",
  close: "Close",
  sharedUntil: (until: string) => `Shared with support until ${until}`,
  stop: "Stop sharing",
  stopped: "Sharing stopped",
} as const;

/** The order card (inbox-whatsapp ux.md "Order card", journey 2). */
export const ORDER_CARD_COPY = {
  loading: "Reading the cart…",
  unreadable: "This cart can't be read right now.",
  inStock: "In stock",
  outOfStock: "Out of stock · left out",
  gone: "No longer sold · left out",
  unknownItem: "An item",
  quantity: (n: number) => `× ${formatCount(n)}`,
  total: (n: number) => `for ${formatCount(n)} ${n === 1 ? "item" : "items"}`,
  pricesToday: "Prices are as on your shop today.",
  nothingInStock: "Nothing in this cart is in stock now.",
  send: "Send checkout link",
  sendAgain: "Send again",
  sending: "Sending…",
  sent: (time: string) => `Link sent · ${time}`,
  ordered: (code: string) => `Ordered · ${code}`,
  windowShut: "Free replies ended. Send the link inside a template.",
  notSent: "Not sent · WhatsApp didn't answer.",
  tryAgain: "Try again",
} as const;
