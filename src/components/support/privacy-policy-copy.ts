/**
 * The privacy policy's words (docs/specs/social-selling/privacy-policy.md, ADR-0067). Every promise here
 * must stay true: Meta's App Review and India's DPDP Act both hold us to it. `**…**` is shown bold.
 */

export type PolicyBlock =
  | { p: string }
  | { h3: string }
  | { bullets: readonly string[] }
  | { table: { head: readonly [string, string]; rows: ReadonlyArray<readonly [string, string]> } };

export interface PolicySection {
  id: string;
  title: string;
  blocks: readonly PolicyBlock[];
}

export const PRIVACY_PAGE_COPY = {
  title: "Privacy policy",
  metaDescription: (app: string) =>
    `What personal data ${app} collects, including from Instagram and WhatsApp, why, who sees it, how long we keep it, and how to delete it.`,
  description: "What we collect, why, who sees it, and what you can do about it.",
  lastUpdated: (on: string) => `Last updated: ${on}`,
  sections: "Privacy policy sections",
  intro: (operator: string, address: string) =>
    `Bhendi Bazaar (bhendi-bazaar.com) is operated by **${operator}**, ${address} ("we", "us").`,
  scope:
    "This policy explains what personal data we collect, why, who we share it with, how long we keep it and what you can do about it. It covers our website, our shop portal, and the tools shops use to sell through Instagram and WhatsApp. We process personal data under India's Digital Personal Data Protection Act, 2023 and the rules made under it.",
  deletionLink: (statusUrl: string) =>
    `*If you asked through Meta:* when you remove our app in Instagram or Facebook and ask for your data to be deleted, Meta tells us. We delete what we can match to that request and give you a confirmation code, which you can check at ${statusUrl} followed by your code. Meta's request may not name your messages to a shop, so to be sure they go too, write to us as above.`,
  writeTo: "To use any of these rights, write to ",
  orWhatsapp: " or WhatsApp us on ",
  actOnDeletion: ". We act on a deletion request at once and complete it **within 30 days**.",
  contactLabel: "Contact:",
  grievanceLabel: "Grievance Officer",
  grievanceBasis: " (Consumer Protection (E-Commerce) Rules, 2020, and the DPDP Act):",
  grievancePromise:
    "We acknowledge every complaint within 48 hours and resolve it within one month. If you are not satisfied, you may complain to the Data Protection Board of India.",
} as const;

export const PRIVACY_SECTIONS: readonly PolicySection[] = [
  {
    id: "who",
    title: "1. Who this is for",
    blocks: [
      {
        bullets: [
          "**Shoppers:** people who browse, buy, bid or ask for offers on Bhendi Bazaar.",
          "**Shops:** businesses that list products here, and the people on their team.",
          "**People who message a shop:** anyone who messages or comments on a shop's Instagram or WhatsApp account that the shop has connected to Bhendi Bazaar, even if they never visit our website.",
        ],
      },
    ],
  },
  {
    id: "collect",
    title: "2. What we collect",
    blocks: [
      { h3: "From shoppers" },
      {
        bullets: [
          "Your account: name, email address, phone number, and your sign-in method (password, or Google if you choose it).",
          "Your orders: delivery addresses, the items you ordered, payment status and order history. We never see or store your full card, UPI or bank details; Razorpay handles those.",
          "Your bids, reviews, wishlist and cart.",
          "Your marketing choices: whether you agreed to hear from a shop or from us, on WhatsApp or by email, when and where you agreed, and the language you chose.",
        ],
      },
      { h3: "From shops" },
      {
        bullets: [
          "The business's details: shop name, address, GST and bank details for payouts, and the names, emails and roles of its team members.",
          "Its products, photos and videos.",
          "**If it connects Instagram or WhatsApp:** the account's name, ID and type, the WhatsApp number, the ID of its WhatsApp Business account, its product catalogue on Meta, its message templates and their approval status, and the access Meta gives us to act for the account.",
        ],
      },
      { h3: "From people who message a shop on Instagram or WhatsApp" },
      {
        bullets: [
          "The messages, story replies and comments you send the shop, and its replies to you.",
          "Your Instagram name and username, or WhatsApp name and number, and the ID Meta gives you for that shop.",
          "Carts you send from the shop's WhatsApp catalogue.",
          "When things were sent, delivered and read.",
          "If the shop uses the WhatsApp Business app alongside Bhendi Bazaar, Meta shares the shop's contacts with us. A contact arrives marked as not having agreed to marketing, and stays that way until you agree yourself.",
        ],
      },
      { h3: "Automatically" },
      {
        bullets: [
          "Cookies only to keep you signed in, to keep sign-in secure, and to recognise a guest's device when they open a shop's checkout link. Your cart is kept in your browser's own storage. We set no advertising or tracking cookies.",
          "Server logs (IP address, browser and the pages requested), used to keep the service running and secure.",
        ],
      },
    ],
  },
  {
    id: "use",
    title: "3. Why we use it",
    blocks: [
      {
        table: {
          head: ["Purpose", "What it uses"],
          rows: [
            ["Take, deliver, cancel, return and refund your orders", "Account, orders, addresses"],
            ["Run auctions", "Bids, account"],
            ["Let a shop answer its Instagram and WhatsApp messages and comments from one inbox, including its automatic replies", "Messages, comments, names, IDs"],
            ["Publish a shop's posts and stories to its own Instagram, and keep its WhatsApp catalogue matching its store", "The shop's connection, products, media"],
            ["Send order updates (for example \"shipped\") while you have an order", "Phone, email, order"],
            ["Send offers and alerts (price drops, back in stock, a cart left behind), **only if you agreed**", "Marketing choices, phone, email, wishlist, cart"],
            ["Show a shop what a WhatsApp send will cost, and stop it at its monthly limit", "The shop's sending history"],
            ["Keep the service secure, prevent fraud, and meet our legal and tax duties", "Logs, orders"],
          ],
        },
      },
      {
        p: "We do not sell personal data. We do not use it for advertising. **We do not use data we receive from Instagram or WhatsApp to train AI models, to build profiles of people, or for any purpose the shop did not ask for.**",
      },
    ],
  },
  {
    id: "meta",
    title: "4. Instagram and WhatsApp: how we act for a shop",
    blocks: [
      { p: "A shop connects its Instagram or WhatsApp account to Bhendi Bazaar through Meta's own permission screen. That permission lets us do only what the shop asks:" },
      {
        bullets: [
          "publish the shop's posts, reels and stories;",
          "show the shop its messages and comments, send its replies, and hide comments it chooses to hide;",
          "send the automatic replies the shop sets up (for example a DM to anyone who comments a keyword);",
          "keep the shop's WhatsApp catalogue up to date with its products and prices;",
          "send WhatsApp messages to people who agreed to receive them, using templates the shop has had approved by Meta.",
        ],
      },
      {
        p: "We never post or message as ourselves from a shop's account. We keep the access Meta gives us encrypted, show it to no one, and delete it when the shop disconnects in Channels in its shop portal. If the shop removes our app in Instagram or Meta's settings instead, Meta stops our access at once; disconnecting in Channels deletes what we stored.",
      },
      {
        p: "**Who reads your messages.** Your conversation with a shop is read by that shop's own team, and answered by the automatic replies that shop set up. **No one at Bhendi Bazaar reads your chats.** Message text is encrypted with a key that belongs to that shop, and no screen our staff use shows it. If a shop asks our support for help with a specific chat, it can share that one chat with us for 48 hours. The shop sees every time our support opens a shared chat, in \"Who has opened your chats\".",
      },
    ],
  },
  {
    id: "marketing",
    title: "5. Marketing: your consent, and how to stop",
    blocks: [
      {
        bullets: [
          "We send marketing only to people who agreed. You can agree through the box at checkout, the \"Get offers on WhatsApp\" button on a shop's page (it opens WhatsApp with YES typed in, and sending it counts as agreeing), by replying YES in a chat, or by accepting a shop's offer to send you news.",
          "Consent is recorded **per sender and per channel**: agreeing to hear from one shop on WhatsApp is not agreeing to hear from another shop, or from us, or by email.",
          "If a shop uploads a list of contacts, it must confirm that each person agreed to hear from it. We record that confirmation, and may stop a shop's sending if Meta or the people it messages report misuse.",
          "**To stop:** reply **STOP** to that sender on WhatsApp, or use the unsubscribe link in any email. It takes effect at once.",
          "Order updates are not marketing. They reach you while you have an order with us.",
          "We limit how often any one sender can message you.",
        ],
      },
    ],
  },
  {
    id: "sharing",
    title: "6. Who we share it with",
    blocks: [
      { p: "We share data only with the services that run Bhendi Bazaar, and only what each one needs:" },
      {
        table: {
          head: ["Service", "What for"],
          rows: [
            ["The shop you buy from or message", "Your order details for fulfilment; your messages and comments to that shop"],
            ["Meta Platforms (Instagram, WhatsApp)", "To publish a shop's posts, deliver its messages, receive yours, and keep its catalogue in sync"],
            ["Razorpay", "To take payments and refunds"],
            ["Shiprocket and its courier partners", "To deliver and return parcels"],
            ["Resend", "To send order and account emails"],
            ["Google", "Sign-in, only if you choose \"Sign in with Google\""],
            ["Cloudflare", "To store and serve product photos and videos, and to make product images and post text with AI from a shop's product photos and details; no shopper or chat data"],
            ["Google Gemini", "To make product images and post text with AI from a shop's product photos and details; no shopper or chat data"],
            ["Vercel and Prisma", "To host the website and its database, and to count visits without identifying you"],
            ["Upstash", "To limit repeated requests, which uses your IP address"],
          ],
        },
      },
      {
        p: "We also disclose data when the law requires it, for example to answer a lawful request from a court or government authority. Some of these providers process data outside India, under their own security commitments.",
      },
    ],
  },
  {
    id: "retention",
    title: "7. How long we keep it",
    blocks: [
      {
        table: {
          head: ["Data", "Kept"],
          rows: [
            ["A shop's Instagram and WhatsApp conversations", "While the shop stays connected; deleted **90 days** after it disconnects in Channels"],
            ["The access Meta gives us for a shop", "Deleted as soon as the shop disconnects in Channels; unusable from the moment it removes our app in Instagram or Meta"],
            ["Your account", "Until you ask us to close it"],
            ["Orders and invoices", "As long as tax and accounting law requires"],
            ["Consent records", "As long as we may message you, and then as long as we need them to show we had your consent"],
            ["After you ask us to delete your data", "A one-way scrambled form (hash) of your phone number, so a shop cannot add you back by uploading a list"],
          ],
        },
      },
    ],
  },
  {
    id: "rights",
    title: "8. Your rights",
    blocks: [
      { p: "Under the DPDP Act you can ask us to:" },
      {
        bullets: [
          "tell you what personal data we hold about you and who we shared it with;",
          "correct or update it;",
          "delete it, where we do not need to keep it by law;",
          "withdraw any consent you gave, as easily as you gave it;",
          "name someone to act for you if you die or cannot act yourself.",
        ],
      },
      { h3: "Deleting Instagram or WhatsApp data" },
      {
        bullets: [
          "*If you are a shop:* disconnect Instagram or WhatsApp in Channels in your shop portal; its conversations are deleted 90 days later. Removing Bhendi Bazaar in Instagram (Settings → Apps and websites) or your Meta Business settings stops our access, but does not delete what we stored, so disconnect too.",
          "*If you messaged or commented on a shop:* write to us with your Instagram username or WhatsApp number. We delete your messages, comments and consent records within 30 days and confirm by email.",
        ],
      },
    ],
  },
  {
    id: "security",
    title: "9. Security",
    blocks: [
      {
        p: "Data travels over HTTPS. The access Meta gives us, and every shop's message text, are encrypted when stored, the messages with a separate key for each shop. Access inside Bhendi Bazaar is limited to what each role needs, and sensitive actions are logged. If a breach affects your personal data, we will tell you and the Data Protection Board of India as the law requires.",
      },
    ],
  },
  {
    id: "children",
    title: "10. Children",
    blocks: [
      {
        p: "Bhendi Bazaar is not meant for anyone under 18, and we do not knowingly collect their data. If you believe a child has given us personal data, write to us and we will delete it.",
      },
    ],
  },
  {
    id: "changes",
    title: "11. Changes to this policy",
    blocks: [
      {
        p: "When we change this policy we update the date at the top. If a change affects how we use data you already gave us, we tell you before it takes effect.",
      },
    ],
  },
  {
    id: "contact",
    title: "12. Contact and grievances",
    blocks: [],
  },
];
