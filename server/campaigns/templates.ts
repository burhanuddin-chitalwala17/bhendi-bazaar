import type { TemplateDefinition } from "@server/channels/whatsapp-port.service";
import {
  CAMPAIGNS_COPY,
  ORDER_BLANK,
  MESSAGE_CATEGORY,
  STARTER_KEY,
  TEMPLATE_BLANK,
  TEMPLATE_LANGUAGE,
  TEMPLATE_STATUS,
  type MessageCategory,
  type StarterKey,
  type TemplateButton,
  type TemplateContent,
  type TemplateLanguage,
  type TemplateStatus,
} from "./campaigns.types";

/** What a template may be and how it goes to Meta (whatsapp-sending D5, Q5, Q22, Q26); pure. */

export const MAX_BODY = 1024;
export const MAX_BLANKS = 3;
export const MAX_BUTTONS = 3;
const MAX_HEADER = 60;
const MAX_BUTTON_TEXT = 25;
export const MAX_REASON = 300;

export const LANGUAGE_CODE: Record<TemplateLanguage, string> = { [TEMPLATE_LANGUAGE.EN]: "en", [TEMPLATE_LANGUAGE.HI]: "hi" };

const STOP_LINE: Record<TemplateLanguage, string> = {
  [TEMPLATE_LANGUAGE.EN]: "Reply STOP to stop messages",
  [TEMPLATE_LANGUAGE.HI]: "संदेश बंद करने के लिए STOP लिखें",
};

/** What Meta's review sees for each blank. */
const SAMPLE: Record<string, string> = {
  [TEMPLATE_BLANK.CUSTOMER_NAME]: "Ayesha",
  [TEMPLATE_BLANK.SHOP_NAME]: "Niqab Boutique",
  [TEMPLATE_BLANK.PRODUCT]: "Black nidha abaya",
  [TEMPLATE_BLANK.PRICE]: "₹2,200",
  [TEMPLATE_BLANK.PRODUCT_LINK]: "https://bhendibazaar.com/p/abaya",
  [ORDER_BLANK.ORDER_CODE]: "BB-7KQ2",
  [ORDER_BLANK.TRACKING_LINK]: "https://www.delhivery.com/track/package/1234567890",
};

const BLANK = /\{\{\s*([A-Za-z_]+)\s*\}\}/g;

export function blanksOf(text: string): string[] {
  return [...text.matchAll(BLANK)].map((m) => m[1].toUpperCase());
}

/** The editor's refusals, in ux.md's words; null when Meta may be asked. */
export function refusalOf(content: Pick<TemplateContent, "header" | "body" | "buttons">): string | null {
  const body = content.body.trim();
  if (!body) return CAMPAIGNS_COPY.templateEmpty;
  if (body.length > MAX_BODY) return CAMPAIGNS_COPY.templateTooLong;
  const blanks = blanksOf(body);
  if (blanks.some((b) => !Object.hasOwn(TEMPLATE_BLANK, b))) return CAMPAIGNS_COPY.templateUnknownBlank;
  if (new Set(blanks).size > MAX_BLANKS) return CAMPAIGNS_COPY.templateTooManyBlanks;
  if (/^\{\{/.test(body) || /\}\}$/.test(body)) return CAMPAIGNS_COPY.templateBlankAtEdge;
  if (content.header && (content.header.length > MAX_HEADER || blanksOf(content.header).length > 0)) return CAMPAIGNS_COPY.templateHeader;
  if (content.buttons.length > MAX_BUTTONS) return CAMPAIGNS_COPY.templateTooManyButtons;
  if (content.buttons.some((b) => !b.text.trim() || b.text.length > MAX_BUTTON_TEXT || (b.kind === "URL" && !/^https:\/\/\S+$/.test(b.url)))) {
    return CAMPAIGNS_COPY.templateButton;
  }
  return null;
}

/** Meta's name for a shop's own template; never the `bb_` our starters hold. Null when nothing is left. */
export function metaNameOf(title: string): string | null {
  const name = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  if (!name) return null;
  return name.startsWith("bb_") ? `my_${name}` : name;
}

export function starterName(key: StarterKey): string {
  return `bb_${key}`;
}

/** The footer a template carries: marketing always ends with the STOP line (Q5). */
export function footerFor(category: MessageCategory, language: TemplateLanguage): string | null {
  return category === MESSAGE_CATEGORY.MARKETING ? STOP_LINE[language] : null;
}

function metaButton(button: TemplateButton): Record<string, unknown> {
  const text = button.text;
  if (button.kind === "URL") return { type: "URL", text, url: button.url };
  return button.kind === "PRODUCTS" ? { type: "MPM", text } : { type: "QUICK_REPLY", text };
}

/** Whether a template's button opens products, so a send must name some and a chat cannot send it (Q32). */
export function hasProducts(content: { buttons?: unknown }): boolean {
  return Array.isArray(content.buttons) && content.buttons.some((b) => (b as { kind?: unknown })?.kind === "PRODUCTS");
}

/** The one section's title in a multi-product message: Meta requires one, at most 24 characters (Q32). */
export const PRODUCT_SECTION_TITLE: Record<TemplateLanguage, string> = {
  [TEMPLATE_LANGUAGE.EN]: "Picked for you",
  [TEMPLATE_LANGUAGE.HI]: "आपके लिए चुने गए",
};

/** Our template as Meta's `message_templates` takes it, with named parameters (Q22). */
export function metaDefinition(t: { name: string; language: TemplateLanguage; category: MessageCategory; content: TemplateContent }): TemplateDefinition {
  const names = [...new Set(blanksOf(t.content.body))];
  const body = t.content.body.replace(BLANK, (_m, name: string) => `{{${name.toLowerCase()}}}`);
  const components: Array<Record<string, unknown>> = [];
  if (t.content.header) components.push({ type: "HEADER", format: "TEXT", text: t.content.header });
  components.push({
    type: "BODY",
    text: body,
    ...(names.length > 0 ? { example: { body_text_named_params: names.map((n) => ({ param_name: n.toLowerCase(), example: SAMPLE[n] ?? n })) } } : {}),
  });
  if (t.content.footer) components.push({ type: "FOOTER", text: t.content.footer });
  if (t.content.buttons.length > 0) components.push({ type: "BUTTONS", buttons: t.content.buttons.map(metaButton) });
  return { name: t.name, language: LANGUAGE_CODE[t.language], category: t.category, components };
}

/** Meta's status in our words; null for one we do not track (deleted, or a word Meta adds). */
export function statusFromMeta(status: string): TemplateStatus | null {
  switch (status.toUpperCase()) {
    case "APPROVED":
      return TEMPLATE_STATUS.APPROVED;
    case "PENDING":
    case "IN_APPEAL":
      return TEMPLATE_STATUS.IN_REVIEW;
    case "REJECTED":
      return TEMPLATE_STATUS.REJECTED;
    case "PAUSED":
      return TEMPLATE_STATUS.PAUSED;
    case "DISABLED":
      return TEMPLATE_STATUS.DISABLED;
    default:
      return null;
  }
}

/** Meta's category as ours; null for one we cannot price (authentication), which keeps what we had. */
export function categoryFromMeta(category: string | null): MessageCategory | null {
  const c = category?.toUpperCase();
  return c === MESSAGE_CATEGORY.MARKETING || c === MESSAGE_CATEGORY.UTILITY ? c : null;
}

export function languageFromMeta(code: string): TemplateLanguage | null {
  const base = code.toLowerCase().split("_")[0];
  return base === "en" ? TEMPLATE_LANGUAGE.EN : base === "hi" ? TEMPLATE_LANGUAGE.HI : null;
}

// ── The starter set (R5, Q3, Q26) ───────────────────────────────────────────

/**
 * When a native reader checked the Hindi below (Q3). Until it is set, only the English goes to Meta:
 * Hindi is not submitted unread (Q26).
 */
export const HINDI_REVIEWED_ON: string | null = null;

interface Starter {
  key: StarterKey;
  category: MessageCategory;
  /** Meta requires a text heading on a multi-product template (Q32). */
  header?: Record<TemplateLanguage, string>;
  body: Record<TemplateLanguage, string>;
  buttons?: Record<TemplateLanguage, TemplateButton[]>;
}

const M = MESSAGE_CATEGORY.MARKETING;
const U = MESSAGE_CATEGORY.UTILITY;

const STARTERS: readonly Starter[] = [
  {
    key: STARTER_KEY.NEW_ARRIVALS,
    category: M,
    body: {
      EN: "Hi {{CUSTOMER_NAME}}! New at {{SHOP_NAME}}: {{PRODUCT}}. Take a look before it goes.",
      HI: "नमस्ते {{CUSTOMER_NAME}}! {{SHOP_NAME}} में नया आया है: {{PRODUCT}}। ख़त्म होने से पहले देख लीजिए।",
    },
  },
  {
    key: STARTER_KEY.OFFER,
    category: M,
    body: {
      EN: "Hi {{CUSTOMER_NAME}}! {{SHOP_NAME}} has an offer for you: {{PRODUCT}}, now {{PRICE}}.",
      HI: "नमस्ते {{CUSTOMER_NAME}}! {{SHOP_NAME}} की ओर से आपके लिए ऑफ़र: {{PRODUCT}}, अब {{PRICE}} में।",
    },
  },
  {
    key: STARTER_KEY.BACK_IN_STOCK,
    category: M,
    body: {
      EN: "Good news, {{CUSTOMER_NAME}}: {{PRODUCT}} is back in stock at {{SHOP_NAME}}.",
      HI: "ख़ुशख़बरी, {{CUSTOMER_NAME}}: {{PRODUCT}} फिर से {{SHOP_NAME}} में उपलब्ध है।",
    },
  },
  {
    key: STARTER_KEY.ORDER_UPDATE,
    category: MESSAGE_CATEGORY.UTILITY,
    body: {
      EN: "Hi {{CUSTOMER_NAME}}, there is an update on your order of {{PRODUCT}} from {{SHOP_NAME}}. Open your order for the details.",
      HI: "नमस्ते {{CUSTOMER_NAME}}, {{SHOP_NAME}} से आपके {{PRODUCT}} के ऑर्डर पर नई जानकारी है। ब्योरे के लिए अपना ऑर्डर खोलें।",
    },
  },
  // Per-event order updates (order-updates Q12): ux.md's words, each naming the order and the shop. No blank ends a
  // body: Meta refuses a parameter at either edge.
  {
    key: STARTER_KEY.ORDER_CONFIRMED,
    category: U,
    body: {
      EN: "Your order {{ORDER_CODE}} from {{SHOP_NAME}} is confirmed ✓ We'll message you here when it ships.",
      HI: "आपका ऑर्डर {{ORDER_CODE}}, {{SHOP_NAME}} से, कन्फ़र्म हो गया है ✓ भेजे जाने पर हम आपको यहाँ बताएँगे।",
    },
  },
  {
    key: STARTER_KEY.ORDER_SHIPPED,
    category: U,
    body: {
      EN: "Shipped 🚚 Track: {{TRACKING_LINK}} for your order {{ORDER_CODE}} from {{SHOP_NAME}}.",
      HI: "भेज दिया गया 🚚 ट्रैक करें: {{TRACKING_LINK}} पर, आपके ऑर्डर {{ORDER_CODE}} के लिए, {{SHOP_NAME}} से।",
    },
  },
  {
    key: STARTER_KEY.ORDER_DELIVERED,
    category: U,
    body: {
      EN: "Delivered. Enjoy! 🌙 Your order {{ORDER_CODE}} from {{SHOP_NAME}} has arrived.",
      HI: "डिलीवर हो गया। आनंद लें! 🌙 {{SHOP_NAME}} से आपका ऑर्डर {{ORDER_CODE}} पहुँच गया है।",
    },
  },
  {
    key: STARTER_KEY.ORDER_CANCELLED,
    category: U,
    body: {
      EN: "Your items from {{SHOP_NAME}} in order {{ORDER_CODE}} were cancelled. Any refund due is on its way to you.",
      HI: "ऑर्डर {{ORDER_CODE}} में {{SHOP_NAME}} से आपके आइटम रद्द कर दिए गए हैं। जो भी रिफ़ंड बनता है, वह आपको भेजा जा रहा है।",
    },
  },
  {
    key: STARTER_KEY.ORDER_REFUNDED,
    category: U,
    body: {
      EN: "Your refund for order {{ORDER_CODE}} from {{SHOP_NAME}} has started. It reaches your account in 5–7 working days.",
      HI: "ऑर्डर {{ORDER_CODE}} ({{SHOP_NAME}}) का आपका रिफ़ंड शुरू हो गया है। यह 5–7 कामकाजी दिनों में आपके खाते में पहुँचेगा।",
    },
  },
  {
    key: STARTER_KEY.ABANDONED_CART,
    category: M,
    body: {
      EN: "Hi {{CUSTOMER_NAME}}, you left {{PRODUCT}} in your cart at {{SHOP_NAME}}. It's still waiting for you.",
      HI: "नमस्ते {{CUSTOMER_NAME}}, आपने {{SHOP_NAME}} पर अपनी कार्ट में {{PRODUCT}} छोड़ा था। वह अब भी आपका इंतज़ार कर रहा है।",
    },
  },
  {
    key: STARTER_KEY.AUCTION,
    category: M,
    body: {
      EN: "Hi! {{SHOP_NAME}} is auctioning {{PRODUCT}}. Bids start at {{PRICE}}.",
      HI: "नमस्ते! {{SHOP_NAME}} पर {{PRODUCT}} की नीलामी हो रही है। बोली {{PRICE}} से शुरू है।",
    },
  },
  {
    key: STARTER_KEY.FIRST_OFFER,
    category: M,
    body: {
      EN: "Hi {{CUSTOMER_NAME}}! {{SHOP_NAME}} here. Our latest: {{PRODUCT}}. Want our new arrivals and offers here?",
      HI: "नमस्ते {{CUSTOMER_NAME}}! हम {{SHOP_NAME}} से हैं। हमारा नया: {{PRODUCT}}। क्या आप यहाँ हमारे नए आइटम और ऑफ़र पाना चाहेंगे?",
    },
    buttons: {
      EN: [
        { kind: "QUICK_REPLY", text: "Yes, keep me posted" },
        { kind: "QUICK_REPLY", text: "Stop messages" },
      ],
      HI: [
        { kind: "QUICK_REPLY", text: "हाँ, बताते रहें" },
        { kind: "QUICK_REPLY", text: "संदेश बंद करें" },
      ],
    },
  },
  {
    key: STARTER_KEY.PRODUCTS,
    category: M,
    header: { EN: "New in for you", HI: "आपके लिए नया" },
    body: {
      EN: "Hi {{CUSTOMER_NAME}}! Here is what's new at {{SHOP_NAME}}. Tap below to see each one and its price.",
      HI: "नमस्ते {{CUSTOMER_NAME}}! {{SHOP_NAME}} में यह नया आया है। हर आइटम और उसकी क़ीमत देखने के लिए नीचे टैप करें।",
    },
    buttons: {
      EN: [{ kind: "PRODUCTS", text: "View items" }],
      HI: [{ kind: "PRODUCTS", text: "आइटम देखें" }],
    },
  },
];

export interface StarterTemplate {
  key: StarterKey;
  name: string;
  language: TemplateLanguage;
  category: MessageCategory;
  content: TemplateContent;
}

/** Every starter in every language, Hindi only once it has been read (Q26). */
export function starterTemplates(hindiReviewedOn: string | null = HINDI_REVIEWED_ON): StarterTemplate[] {
  const languages: TemplateLanguage[] = hindiReviewedOn ? [TEMPLATE_LANGUAGE.EN, TEMPLATE_LANGUAGE.HI] : [TEMPLATE_LANGUAGE.EN];
  return STARTERS.flatMap((s) =>
    languages.map((language) => ({
      key: s.key,
      name: starterName(s.key),
      language,
      category: s.category,
      content: { header: s.header?.[language] ?? null, body: s.body[language], footer: footerFor(s.category, language), buttons: s.buttons?.[language] ?? [] },
    })),
  );
}
