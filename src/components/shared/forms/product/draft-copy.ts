/** Words for the form on a draft (listing-drafts ux.md S2-S5 copy deck, ADR-0067). */

export const SAVE_LINE_COPY = {
  idle: "Saved as you go once you start",
  saving: "Saving…",
  justNow: "Draft saved just now",
  minutesAgo: (n: number) => `Draft saved ${n} ${n === 1 ? "minute" : "minutes"} ago`,
  hoursAgo: (n: number) => `Draft saved ${n} ${n === 1 ? "hour" : "hours"} ago`,
  notSavedYet: "Not saved yet — we'll keep trying.",
  waiting: (photos: number) =>
    photos === 0 ? "Your typing waits on this phone." : `Your typing and ${photos} ${photos === 1 ? "photo" : "photos"} wait on this phone.`,
  toFix: (n: number) => `Not saved — ${n} to fix · Show`,
} as const;

export const PHOTO_TILE_COPY = {
  uploading: "Uploading",
  waiting: "Waiting to upload",
  failed: "Couldn't upload",
  tryAgain: "Try again",
  refused: (reason: string) => `This file can't be used: ${reason}`,
  remove: "Remove",
  addOffline: "Add photos",
  offlineHint: "You're offline. Photos you add wait on this phone and upload when the connection is back.",
  list: "Photos waiting to upload",
} as const;

export const DRAFT_NOTICE_COPY_V2 = {
  conflictMark: "Your change",
  removed: "This draft was removed on another device.",
  backToDrafts: "Back to drafts",
  putOnSaleElsewhere: "This was put on sale on another device. Your changes here aren't saved yet.",
  openProduct: "Open product",
  dismiss: "Close",
} as const;

export const PUT_ON_SALE_COPY = {
  busy: "Putting on sale…",
  sheetTitle: "Almost there",
  sheetBody: (n: number) => `Buyers need ${n} more ${n === 1 ? "thing" : "things"} before this can go on sale on Bhendi-Bazaar.Com.`,
  goTo: (item: string) => `Go to ${item}`,
  keepDraft: "Keep it as a draft",
  sheetFooter: "Your draft is saved. Nothing you typed is lost.",
  item: {
    photo: "Photo",
    name: "Name",
    category: "Category",
    price: "Price",
    stock: "Stock",
    weight: "Packed weight",
    description: "Description",
  },
  hint: {
    photo: "the one buyers see first",
    name: "what buyers search for",
    category: "so buyers can find it",
    price: "what buyers pay",
    stock: "zero is fine, it shows as out of stock",
    weight: "so shipping can be priced",
    description: "what it is, what it's made of, its size",
  },
  noAddressHint: "Where is this kept? Add your shop address once.",
  offlineTitle: "Put on sale",
  offline: "You're offline. This goes on sale when the connection is back — keep this screen open.",
  cancel: "Cancel",
  failed: "Couldn't put it on sale just now. Your draft is saved. Try again.",
  stillWaiting: "Still waiting. It may already be on sale — check Products before trying again.",
  checkProducts: "Check Products",
  tryAgain: "Try again",
  already: "This is already on sale.",
  viewProduct: "View product",
  zeroStock: "Stock is 0 — it shows as out of stock until you add some.",
  closeSheet: "Close",
} as const;

export const REMOVE_DRAFT_COPY = {
  title: "Remove this draft?",
  body: "It leaves your drafts. Its photos stay in your library. Its chat goes too.",
  confirm: "Remove draft",
  keep: "Keep it",
  removed: "Draft removed",
  failed: "Couldn't remove it just now. Try again.",
  openMenu: "Remove draft…",
  putOnSale: "This was put on sale, so it can't be removed. Archive it instead to take it off sale.",
  close: "Close",
} as const;

/** "Carry on?" (ux.md S8): a product kept on this device from before drafts. */
export const CARRY_ON_COPY = {
  notice: "We kept a product you were making on this device — carry on?",
  carryOn: "Carry on",
  discard: "Discard",
  photosLost: "Its photos weren't uploaded — add them again.",
  addPhotos: "Add photos",
  failed: "Couldn't make the draft just now. Try again.",
  tryAgain: "Try again",
  unreadable: "We couldn't read what was kept on this device.",
  close: "Close",
} as const;
