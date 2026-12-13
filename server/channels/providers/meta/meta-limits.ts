/**
 * Limits Meta publishes, as data with their source and the day they were checked (social-selling
 * TRD A-D4). Meta's own pages disagree and change, so a figure that can be read live (Instagram's
 * daily publishing quota) is read, and these are the plan the pacing starts from.
 */
export interface MetaLimit {
  value: number;
  unit: string;
  source: string;
  checked: string;
}

export const META_LIMITS = {
  /** API-published posts per Instagram account per rolling 24 hours; carousels count once. Read live before each publish. */
  instagramPostsPerDay: {
    value: 100,
    unit: "posts / 24 h",
    source: "developers.facebook.com Instagram Platform › Content Publishing (pages also cite 25 and 50)",
    checked: "2026-11-23",
  },
  /** Containers an Instagram account may create per rolling 24 hours. */
  instagramContainersPerDay: {
    value: 400,
    unit: "containers / 24 h",
    source: "developers.facebook.com Instagram Platform › IG User Media",
    checked: "2026-11-23",
  },
  /** Messages per second per WhatsApp number, inbound and outbound together; 1,000 after an upgrade. */
  whatsappMessagesPerSecond: {
    value: 80,
    unit: "messages / s",
    source: "developers.facebook.com WhatsApp Business Platform › Throughput",
    checked: "2026-11-23",
  },
  /** Hours after a buyer's last message in which a WhatsApp reply is free-form; after it, only a template. */
  whatsappServiceWindowHours: {
    value: 24,
    unit: "hours",
    source: "developers.facebook.com WhatsApp Business Platform › Conversations › Customer service windows",
    checked: "2026-12-04",
  },
  /** The largest file a WhatsApp message carries (documents; pictures, audio and video are smaller). */
  whatsappMediaMaxBytes: {
    value: 100 * 1024 * 1024,
    unit: "bytes",
    source: "developers.facebook.com WhatsApp Cloud API › Media › Supported media types",
    checked: "2026-12-04",
  },
  /** Reply buttons on one WhatsApp interactive message, and characters in each title. */
  whatsappReplyButtons: {
    value: 3,
    unit: "buttons",
    source: "developers.facebook.com WhatsApp Cloud API › Interactive reply buttons messages",
    checked: "2026-12-04",
  },
  whatsappReplyButtonTitle: {
    value: 20,
    unit: "characters",
    source: "developers.facebook.com WhatsApp Cloud API › Interactive reply buttons messages",
    checked: "2026-12-04",
  },
  /** Items in one catalogue `items_batch` call. */
  catalogueItemsPerBatch: {
    value: 5000,
    unit: "items / call",
    source: "developers.facebook.com Marketing API › Product Catalog › items_batch",
    checked: "2026-11-23",
  },
  /** Characters in a catalogue item's title. */
  catalogueTitleChars: {
    value: 200,
    unit: "characters",
    source: "developers.facebook.com Commerce Platform › Catalog › Supported fields (title)",
    checked: "2026-11-25",
  },
  /** Characters in a catalogue item's description. */
  catalogueDescriptionChars: {
    value: 9999,
    unit: "characters",
    source: "developers.facebook.com Commerce Platform › Catalog › Supported fields (description)",
    checked: "2026-11-25",
  },
  /** Characters in a catalogue item's brand. */
  catalogueBrandChars: {
    value: 100,
    unit: "characters",
    source: "developers.facebook.com Commerce Platform › Catalog › Supported fields (brand)",
    checked: "2026-11-25",
  },
  /** Additional images on one catalogue item, after its main image. */
  catalogueAdditionalImages: {
    value: 20,
    unit: "images",
    source: "developers.facebook.com Commerce Platform › Catalog › Supported fields (additional_image_link)",
    checked: "2026-11-25",
  },
  /** Hours after a person's last Instagram DM in which any reply is free. */
  instagramFreeReplyHours: {
    value: 24,
    unit: "hours",
    source: "INTEGRATIONS.md › What an inbox receives and may do (checked 2026-11-21)",
    checked: "2026-11-21",
  },
  /** Days after a person's last Instagram DM in which a person may still reply, tagged HUMAN_AGENT. */
  instagramHumanAgentDays: {
    value: 7,
    unit: "days",
    source: "INTEGRATIONS.md › What an inbox receives and may do (checked 2026-11-21)",
    checked: "2026-11-21",
  },
  /** Days after a comment within which one private reply may be sent. */
  instagramPrivateReplyDays: {
    value: 7,
    unit: "days",
    source: "INTEGRATIONS.md › What an inbox receives and may do (checked 2026-11-21)",
    checked: "2026-11-21",
  },
  /** Quick replies under one Instagram message. */
  instagramQuickReplies: {
    value: 13,
    unit: "buttons / message",
    source: "developers.facebook.com Instagram Platform › Messaging API › Quick Replies",
    checked: "2026-12-01",
  },
  /** A quick reply's label, in characters; a longer one is cut by Instagram. */
  instagramQuickReplyTitle: {
    value: 20,
    unit: "characters",
    source: "developers.facebook.com Instagram Platform › Messaging API › Quick Replies",
    checked: "2026-12-01",
  },
  /** Ice breakers on an Instagram profile. */
  instagramIceBreakers: {
    value: 4,
    unit: "questions",
    source: "developers.facebook.com Instagram Platform › Messaging API › Ice Breakers",
    checked: "2026-12-01",
  },
  /**
   * Conversations per page of the re-read, and messages expanded in each. Meta publishes no figure: its answer
   * time grows with both, and 25 × 20 outran the Graph client's ten seconds on every run (inbox-instagram Q17).
   */
  instagramConversationsPerPage: {
    value: 3,
    unit: "conversations / page",
    source: "Measured on the dev account: 25 × 20 timed out at 10 s; 5 × 10 took 5.0–6.4 s, 5 × 5 5.7 s, 3 × 10 3.8 s, so 3 × 10 keeps the most margin under the client's 10 s",
    checked: "2026-12-06",
  },
  instagramMessagesPerConversation: {
    value: 10,
    unit: "messages / conversation",
    source: "Measured on the dev account: 25 × 20 timed out at 10 s; 5 × 10 took 5.0–6.4 s, 5 × 5 5.7 s, 3 × 10 3.8 s, so 3 × 10 keeps the most margin under the client's 10 s",
    checked: "2026-12-06",
  },
} as const satisfies Record<string, MetaLimit>;

/**
 * The pace each lane starts at (A-D9): well under Meta's ceiling, leaving room for the shop's own
 * app and the inbox. Slowed further when usage headers pass `PRESSURE_SLOWDOWN`.
 */
export const LANE_PACE_PER_SECOND = {
  whatsappMessages: 20,
  instagramMessages: 10,
} as const;

/** A usage header above this share of a limit slows the lane until its reset (A-D9). */
export const PRESSURE_SLOWDOWN = 0.75;
