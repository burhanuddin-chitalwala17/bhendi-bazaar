/** The product console's words (ADR-0067): the list, a product's page, adding, editing, reviews. */
export const PRODUCT_CONSOLE_COPY = {
  toast: {
    deleted: "Product deleted",
    deleteFailed: "Could not delete the product",
    restored: "Product restored",
    teamSaved: (shopName: string) => `Saved. ${shopName} will see what changed.`,
  },
  view: {
    back: "Back to products",
    description: "Product details",
    seeLive: "See it live",
    edit: "Edit product",
  },
  list: {
    tabs: "Which products",
    table: "Products",
    loading: "Loading products",
    searchPlaceholder: "Search by name or SKU",
    searchLabel: "Search products",
    search: "Search",
    category: "Category",
    allCategories: "All categories",
    wishlistedOnly: "Wishlisted only",
  },
  rowMenu: {
    actionsFor: (name: string) => `Actions for ${name}`,
    view: "View",
    edit: "Edit",
    copy: "Copy product",
    restore: "Restore",
    archive: "Archive",
    delete: "Delete…",
    deleteBody: "Deleting is permanent and cannot be undone. It only works for a product nothing refers to yet — once it appears on an order, a promotion or a bidding event it is refused, because removing it would break those records. To take a product off the storefront instead, use Archive: it keeps everything and can be undone.",
    cancel: "Cancel",
    deletePermanently: "Delete permanently",
  },
  add: {
    copiedFrom: "Copied from",
    copiedWhat: "— description, category, details and flags. Add photos, a name, price and stock.",
    copyFrom: "Copy from product",
    copies: "Copies description, category, attributes and flags",
    searchPlaceholder: "Search by name or SKU",
    searchLabel: "Search products to copy",
    startBlank: "Start blank instead",
  },
  archived: {
    notice: "This product is archived. Restore it to edit.",
    restore: "Restore",
  },
  reviews: {
    searchPlaceholder: "Search reviews...",
    search: "Search",
    allReviews: "All reviews",
    allTypes: "All types",
    verified: "Verified purchase",
    notVerified: "Not verified",
    allRatings: "All ratings",
    stars: (rating: number) => (rating === 5 ? "5 stars" : `${rating}+ stars`),
    open: "Open review",
    ratingOnly: "No words — a rating only.",
    deletedOn: "The author deleted this on",
    keptHere: ". It is kept here and shown to nobody else.",
    restore: "Restore review",
    withdraw: "Withdraw review",
    close: "Close",
  },
} as const;

export const PRODUCT_ACTIONS_COPY = {
  created: "Product created successfully!",
  updated: "Product updated successfully!",
  restoreFailed: "Could not restore the product",
  archived: "Product archived",
  restored: "Product restored",
  archiveFailed: "Could not archive the product",
} as const;

export const PRODUCTS_LIST_EMPTY_COPY = {
  noneTitle: "No products yet",
  noneBody: "Add your first product. It stays a draft until you put it on sale.",
  add: "Add a product",
  filteredTitle: "Nothing here",
  filteredBody: "No product matches this view. Try another tab or search.",
} as const;

export const PRODUCT_ADD_HEADER_COPY = {
  back: "Back to products",
  parent: "Products",
  teamTitle: "Add product for this shop",
  title: "Add product",
} as const;

export const PRODUCT_EDIT_HEADER_COPY = {
  draftTitle: (name: string) => (name.trim() ? `Draft: ${name}` : "Untitled draft"),
  /** The parent the breadcrumb names, by where the edit was opened from. */
  parent: "Products",
  parentTeam: "Product",
  parentOpener: "Back",
  title: (name: string) => `Edit: ${name}`,
} as const;

export const REVIEW_STATE_COPY = {
  deleted: "Deleted by author",
  withdrawn: "Withdrawn",
  published: "Published",
} as const;

export const REVIEWS_TABLE_TOAST_COPY = {
  updated: "Review updated",
} as const;

export const PRODUCT_SHELF_COPY = {
  onSale: "On sale",
  lowStock: "Low stock",
  soldOut: "Sold out",
  drafts: "Drafts",
  archived: "Archived",
} as const;

/** The Drafts shelf and a draft's own page (listing-drafts ux.md S1, S6 copy deck). */
export const DRAFTS_LIST_COPY = {
  untitled: "Untitled",
  emptyTitle: "No drafts",
  emptyBody: "A product you start is kept here until you put it on sale.",
  badge: "Draft",
  ready: "Ready to put on sale",
  thingsLeft: (n: number) => (n === 1 ? "1 thing left" : `${n} things left`),
  /** "2 things left · Packed weight, Description", then "+{n} more" past two (ux.md Long content). */
  thingsLeftNamed: (n: number, firstTwo: string[]) =>
    `${n === 1 ? "1 thing left" : `${n} things left`} · ${firstTwo.join(", ")}${n > firstTwo.length ? ` +${n - firstTwo.length} more` : ""}`,
  madeByTeam: "Made by the Bhendi-Bazaar.Com team",
  leftToDo: "Left to do",
  columns: { product: "Product", changed: "Changed", status: "Status", actions: "Actions" },
  noTime: "—",
  changed: (when: string) => `Changed ${when}`,
  /** R14: a draft a batch made says which (bulk-photo-drop ux.md B9). */
  fromBatch: (date: string) => `from batch of ${date}`,
  continue: "Continue",
  removeDraft: "Remove draft…",
  footer: "Drafts are saved as you go and open on any phone or computer you sign in on. Continue picks up where you left off. Buyers see nothing until you tap Put on sale.",
  ago: {
    justNow: "just now",
    minutes: (n: number) => (n === 1 ? "1 minute ago" : `${n} minutes ago`),
    hours: (n: number) => (n === 1 ? "1 hour ago" : `${n} hours ago`),
    days: (n: number) => (n === 1 ? "1 day ago" : `${n} days ago`),
  },
} as const;

/** A draft's own page (ux.md S6). */
export const DRAFT_PAGE_COPY = {
  thingsLeftBefore: (n: number) => `${n === 1 ? "1 thing" : `${n} things`} left before Put on sale`,
  notAdded: "Not added yet",
  photoAdded: "Added",
  weightKg: (kg: number) => `${kg} kg`,
  gone: "This product no longer exists.",
  goneAction: "Back to products",
  summary: "What this draft holds",
} as const;
