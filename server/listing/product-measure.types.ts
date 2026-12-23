/** How a product came to be, for the AI listing measures (listing-drafts D14); declared once. */
export const MADE_AS = {
  FORM: "FORM",
  COPY: "COPY",
  TEAM: "TEAM",
  CHAT: "CHAT",
  BULK: "BULK",
  SPREADSHEET: "SPREADSHEET",
  MARKETPLACE: "MARKETPLACE",
  /** On sale before drafts existed: its row is made at its first save, so no measure mistakes it for a draft. */
  BEFORE_DRAFTS: "BEFORE_DRAFTS",
} as const;
export type MadeAs = (typeof MADE_AS)[keyof typeof MADE_AS];

/** A draft's make or autosave, as the measure hears it after the command commits. */
export interface DraftSavedMeasure {
  productId: string;
  orgId: string;
  madeAs: MadeAs;
  /** The device's count for this save; summed into the row. */
  activeSeconds?: number;
  /** The facts and measurements a copy brought, counted once when the draft is made. */
  copied?: { facts?: object; measurements?: object };
}

/** The type's questions and who answered them, counted at Put on sale (R12). */
export interface QuestionShare {
  questionsAsked: number;
  /** Answers the shop gave itself, copied ones included; the row subtracts what the copy brought. */
  answeredByProduct: number;
}

/** What the repository writes for a draft save. */
export type DraftSavedRow = Omit<DraftSavedMeasure, "copied"> & { answeredByCopy?: number };

/** A product that went on sale by another road than a draft: a sheet row, a marketplace listing, or one from before drafts. */
export interface MadeOnSaleMeasure {
  productId: string;
  putOnSaleAt: Date;
}

/** Where a switch between the chat and the form went (listing-chat D11, R17). */
export type SwitchedTo = "FORM" | "CHAT";
