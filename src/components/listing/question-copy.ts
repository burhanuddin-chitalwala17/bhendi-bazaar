/** Words of the question card, shared by Add many products and the chat (bulk-photo-drop ux.md B5, listing-chat). */

export const QUESTION_COPY = {
  notSure: "Not sure",
  other: "Other",
  otherLabel: "Type your answer",
  otherRead: "Use this answer",
  pickFirst: "Pick an answer first.",
  tickOne: "Tick at least one product.",
  yes: "Yes",
  no: "No",
  more: (n: number) => `+${n} more`,
  searchAnswers: "Search the answers",
  noMatchShort: "Nothing matches. Try another word, or Other.",
  noMatch: (fact: string) => `We couldn't match that to ${fact}. Pick one of these, or say it another way.`,
  readFailed: "Couldn't read that just now. Try again.",
  products: "Products this applies to",
  typedAnswer: "Your answer",
  back: "‹ Back",
  skip: "Skip ›",
  next: "Next ›",
  dotsOf: (i: number, n: number) => `Question ${i} of ${n}`,
} as const;
