/**
 * Every page of our own, as the one place its address is spelled (ADR-0067). A link, a redirect,
 * an email or a revalidation builds its path here, so moving a page is one edit. Paths only, never
 * an origin: the browser uses them as they are, the server prefixes `appUrl()`.
 *
 * Neutral on purpose: `server/` may not import `src/`, and both need these.
 */
type Id = string;

export const ROUTES = {
  home: "/",
  shopAll: "/shop",
  offers: "/offers",
  search: "/s",
  cart: "/cart",
  checkout: "/checkout",
  wishlist: "/wishlist",
  orders: "/orders",
  profile: "/profile",
  business: "/business",
  /** The same page opened on its partner side (one page, two audiences). */
  businessPartner: "/business?for=partner",
  signIn: "/signin",
  signUp: "/signup",
  forgotPassword: "/forgot-password",
  resetPassword: "/reset-password",
  policies: "/policies",
  /** Its own page, because Meta's App Review needs a privacy policy URL (social-selling privacy-policy.md). */
  privacy: "/privacy",
  /** A person's data deletion request, by the reference Meta gave them (social-selling meta-foundation R7). */
  dataDeletion: (code: string) => `/data-deletion/${code}`,
  /** A marketing email's unsubscribe page, and where its Undo lands (notification-hub/hub-marketing D3). */
  unsubscribe: (token: string) => `/unsubscribe/${token}`,
  unsubscribeUndone: (token: string) => `/unsubscribe/${token}/undone`,
  /** A section of the policies page: `returns`, `shipping`, `privacy`, `grievance`… */
  policy: (section: string) => `/policies#${section}`,
  category: (slug: string) => `/category/${slug}`,
  product: (slug: string) => `/product/${slug}`,
  /** A product page opened from an expired checkout link: it shows the expired line (checkout-links R5). */
  productFromExpiredLink: (slug: string) => `/product/${slug}?link=expired`,
  /** A checkout link as sent in a chat (checkout-links D2). */
  checkoutLink: (shopHandle: string, token: string) => `/c/${shopHandle}/${token}`,
  /** The same link with the sizes picked on its size step so far (checkout-links D6). */
  checkoutLinkWithSizes: (shopHandle: string, token: string, sizes: readonly string[]) =>
    `/c/${shopHandle}/${token}?${sizes.map((size) => `size=${encodeURIComponent(size)}`).join("&")}`,
  bid: (slug: string) => `/bid/${slug}`,
  order: (orderId: Id) => `/order/${orderId}`,
  stores: "/store",
  store: (handle: string) => `/store/${handle}`,
  storeShop: (handle: string) => `/store/${handle}/shop`,
  storeAbout: (handle: string) => `/store/${handle}/about`,

  org: {
    root: "/org",
    new: "/org/new",
    home: (orgId: Id) => `/org/${orgId}`,
    products: (orgId: Id) => `/org/${orgId}/products`,
    newProduct: (orgId: Id) => `/org/${orgId}/products/new`,
    bulkProducts: (orgId: Id) => `/org/${orgId}/products/bulk`,
    fixProducts: (orgId: Id) => `/org/${orgId}/products/fix`,
    /** readiness-fix's page for one fact on one channel (bulk-publish R2). */
    fixProductsFor: (orgId: Id, channel: string, fact: string) =>
      `/org/${orgId}/products/fix?channel=${encodeURIComponent(channel)}&fact=${encodeURIComponent(fact)}`,
    product: (orgId: Id, productId: Id) => `/org/${orgId}/products/${productId}`,
    editProduct: (orgId: Id, productId: Id) => `/org/${orgId}/products/${productId}/edit`,
    /** The edit page opened on one section, scrolled to one field (marketplace-publish Q24). */
    editProductField: (orgId: Id, productId: Id, section: string, field: string) => `/org/${orgId}/products/${productId}/edit?section=${section}#${field}`,
    productListing: (orgId: Id, productId: Id, channel: string) => `/org/${orgId}/products/${productId}/listings/${channel}`,
    newProductListing: (orgId: Id, productId: Id, channel: string) => `/org/${orgId}/products/${productId}/listings/${channel}/new`,
    orders: (orgId: Id) => `/org/${orgId}/orders`,
    order: (orgId: Id, orderId: Id) => `/org/${orgId}/orders/${orderId}`,
    channels: (orgId: Id) => `/org/${orgId}/channels`,
    /** The Posts page, on a tab (post-composer ux.md); its "More" pages by `after`. */
    posts: (orgId: Id, tab?: string, after?: string) =>
      `/org/${orgId}/posts${tab ? `?tab=${tab}${after ? `&after=${encodeURIComponent(after)}` : ""}` : ""}`,
    newPost: (orgId: Id) => `/org/${orgId}/posts/new`,
    post: (orgId: Id, postId: Id) => `/org/${orgId}/posts/${postId}`,
    editPost: (orgId: Id, postId: Id) => `/org/${orgId}/posts/${postId}/edit`,
    /** The Status handoff page (whatsapp-status-kit), where a Status-due email leads. */
    postStatus: (orgId: Id, postId: Id) => `/org/${orgId}/posts/${postId}/status`,
    requests: (orgId: Id) => `/org/${orgId}/requests`,
    channelListings: (orgId: Id, channel: string) => `/org/${orgId}/channels/${channel}/listings`,
    channelPublish: (orgId: Id, channel: string) => `/org/${orgId}/channels/${channel}/publish`,
    /** The bulk page: a whole range onto one channel (bulk-publish Q7). */
    channelBulk: (orgId: Id, channel: string) => `/org/${orgId}/channels/${channel}/bulk`,
    channelSettle: (orgId: Id) => `/org/${orgId}/channels/settle`,
    channelFamily: (orgId: Id) => `/org/${orgId}/channels/family`,
    shop: (orgId: Id) => `/org/${orgId}/shop`,
    shopDetails: (orgId: Id) => `/org/${orgId}/shop/details`,
    /** A member's notification switches for this shop (notifications-core D4); the morning email links here. */
    notifications: (orgId: Id) => `/org/${orgId}/shop/details/notifications`,
    /** Messaging settings: the spending limit, hours, quality and Advanced (whatsapp-sending R8); `limit` opens the limit sheet, `hours` scrolls to the hours card. */
    messaging: (orgId: Id, opts: { limit?: boolean; hours?: boolean } = {}) =>
      `/org/${orgId}/shop/details/messaging${opts.limit ? "?limit=1" : ""}${opts.hours ? "#shop-hours" : ""}`,
    messageTemplates: (orgId: Id) => `/org/${orgId}/shop/details/messaging/templates`,
    /** The template editor, empty or prefilled as a copy of `from` (whatsapp-sending Q29). */
    newMessageTemplate: (orgId: Id, from?: string) =>
      `/org/${orgId}/shop/details/messaging/templates/new${from ? `?from=${encodeURIComponent(from)}` : ""}`,
    storefront: (orgId: Id) => `/org/${orgId}/storefront`,
    storefrontLook: (orgId: Id) => `/org/${orgId}/storefront/look`,
    storefrontPreview: (orgId: Id) => `/org/${orgId}/storefront/preview`,
    library: (orgId: Id) => `/org/${orgId}/library`,
    /** The Photos page with the credit sheet open (ai-images improve-with-ai journey 4). */
    libraryCredits: (orgId: Id) => `/org/${orgId}/library?credits=1`,
    listing: (orgId: Id) => `/org/${orgId}/listing`,
    locations: (orgId: Id) => `/org/${orgId}/locations`,
    reviews: (orgId: Id) => `/org/${orgId}/reviews`,
    promotions: (orgId: Id) => `/org/${orgId}/promotions`,
    newPromotion: (orgId: Id) => `/org/${orgId}/promotions/new`,
    editPromotion: (orgId: Id, promotionId: Id) => `/org/${orgId}/promotions/${promotionId}/edit`,
    bidding: (orgId: Id) => `/org/${orgId}/bidding`,
    newBidding: (orgId: Id) => `/org/${orgId}/bidding/new`,
    earnings: (orgId: Id) => `/org/${orgId}/earnings`,
    /** A tab and filter of the inbox (inbox-core ux.md); `filter` "all" is every conversation in the tab. */
    inbox: (orgId: Id, tab?: string, filter?: string) => {
      const query = new URLSearchParams({ ...(tab ? { tab } : {}), ...(filter ? { filter } : {}) }).toString();
      return `/org/${orgId}/inbox${query ? `?${query}` : ""}`;
    },
    /** Customers (audience ux.md): the Audience tab, a chip, a search and a page of it. */
    customers: (orgId: Id, view: { chip?: string; q?: string; page?: number; size?: number } = {}) => {
      const query = new URLSearchParams({
        ...(view.chip ? { chip: view.chip } : {}),
        ...(view.q ? { q: view.q } : {}),
        ...(view.page && view.page > 1 ? { page: String(view.page) } : {}),
        ...(view.size ? { size: String(view.size) } : {}),
      }).toString();
      return `/org/${orgId}/customers${query ? `?${query}` : ""}`;
    },
    customerLists: (orgId: Id) => `/org/${orgId}/customers/lists`,
    /** Customers → Campaigns (whatsapp-campaigns ux.md); `chip` is Drafts, Scheduled or Sent. */
    customerCampaigns: (orgId: Id, chip?: string) => `/org/${orgId}/customers/campaigns${chip ? `?chip=${chip}` : ""}`,
    newCampaign: (orgId: Id) => `/org/${orgId}/customers/campaigns/new`,
    campaign: (orgId: Id, campaignId: Id) => `/org/${orgId}/customers/campaigns/${campaignId}`,
    editCampaign: (orgId: Id, campaignId: Id) => `/org/${orgId}/customers/campaigns/${campaignId}/edit`,
    customerContact: (orgId: Id, contactId: Id, allHistory = false) => `/org/${orgId}/customers/contacts/${contactId}${allHistory ? "?history=all" : ""}`,
    inboxThread: (orgId: Id, conversationId: Id) => `/org/${orgId}/inbox/${conversationId}`,
    /** Yesterday's product questions still needing the shop (product-answers ux.md "Daily strip"). */
    inboxProductQuestions: (orgId: Id) => `/org/${orgId}/inbox/product-questions`,
    /** The Inbox's settings; `tab` "auto-replies" opens Auto-replies (enquiry-autoreplies ux). */
    inboxSettings: (orgId: Id, tab?: string) => `/org/${orgId}/inbox/settings${tab ? `?tab=${encodeURIComponent(tab)}` : ""}`,
  },

  admin: {
    home: "/admin",
    banners: "/admin/banners",
    newBanner: "/admin/banners/new",
    editBanner: (id: Id) => `/admin/banners/${id}/edit`,
    bidding: "/admin/bidding",
    auction: (id: Id) => `/admin/bidding/${id}`,
    carts: "/admin/carts",
    categories: "/admin/categories",
    newCategory: "/admin/categories/new",
    bulkCategories: "/admin/categories/bulk",
    editCategory: (id: Id) => `/admin/categories/${id}/edit`,
    channels: "/admin/channels",
    channel: (channel: string) => `/admin/channels/${channel}`,
    channelType: (channel: string, type: string) => `/admin/channels/${channel}/${encodeURIComponent(type)}`,
    requests: "/admin/requests",
    request: (id: Id) => `/admin/requests/${id}`,
    enhancements: "/admin/enhancements",
    media: "/admin/media",
    orders: "/admin/orders",
    order: (orderId: Id) => `/admin/orders/${orderId}`,
    pickups: "/admin/orders/pickups",
    refunds: "/admin/orders/refunds",
    orgs: "/admin/orgs",
    org: (orgId: Id) => `/admin/orgs/${orgId}`,
    orgNewProduct: (orgId: Id) => `/admin/orgs/${orgId}/products/new`,
    orgBulkProducts: (orgId: Id) => `/admin/orgs/${orgId}/products/bulk`,
    payouts: "/admin/payouts",
    paymentDetails: "/admin/payment-details",
    orgPayouts: (orgId: Id) => `/admin/payouts/${orgId}`,
    productTypes: "/admin/product-types",
    newProductType: "/admin/product-types/new",
    editProductType: (key: string) => `/admin/product-types/${key}/edit`,
    products: "/admin/products",
    product: (id: Id) => `/admin/products/${id}`,
    editProduct: (id: Id) => `/admin/products/${id}/edit`,
    promotions: "/admin/promotions",
    newPromotion: "/admin/promotions/new",
    editPromotion: (id: Id) => `/admin/promotions/${id}/edit`,
    reviews: "/admin/reviews",
    fulfilmentSettings: "/admin/settings/fulfilment",
    shippingProviders: "/admin/shipping/providers",
    users: "/admin/users",
    user: (userId: Id) => `/admin/users/${userId}`,
  },
} as const;
