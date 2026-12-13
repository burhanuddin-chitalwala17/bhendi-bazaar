import type { WhatsAppContactSyncDTO } from "@server/channels/channel-connection.types";
import type { ConsentHistoryEntryDTO, ConsentState, ContactSource } from "./consent.types";

/** The Audience page's chips (ux.md journey 1). Buyers arrives with the checkout box (Q22). */
export const AUDIENCE_CHIP = {
  ALL: "all",
  OPTED_IN: "opted-in",
  NOT_YET: "not-yet",
  STOPPED: "stopped",
} as const;
export type AudienceChip = (typeof AUDIENCE_CHIP)[keyof typeof AUDIENCE_CHIP];

export const isAudienceChip = (value: string | undefined): value is AudienceChip =>
  (Object.values(AUDIENCE_CHIP) as string[]).includes(value ?? "");

export const AUDIENCE_PAGE_SIZE = 25;

/** The audit trail's action for a contact's full number shown (Q19). */
export const NUMBER_VIEWED = "CONTACT_NUMBER_VIEWED";

/** "<n> can get offers on WhatsApp · <n> by email": the shop's own consents only (R1). */
export interface AudienceFiguresDTO {
  whatsapp: number;
  email: number;
  contacts: number;
}

/** One row: the number only as its last four digits (Q19). A null state is Not yet. */
export interface ContactRowDTO {
  id: string;
  name: string | null;
  phoneLast4: string | null;
  whatsapp: ConsentState | null;
  email: ConsentState | null;
  source: ContactSource;
  removedFromPhone: boolean;
}

export interface ContactPageQuery {
  chip: AudienceChip;
  /** A name, or the number's last digits. */
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface ContactPageDTO {
  rows: ContactRowDTO[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ContactDetailDTO extends ContactRowDTO {
  history: ConsentHistoryEntryDTO[];
  /** More history than shown (consent-core ux: last 10, "Show all"). */
  moreHistory: boolean;
}

export const PHONE_CONTACTS = {
  ARRIVED: "arrived",
  ARRIVING: "arriving",
  NOT_SHARED: "not-shared",
} as const;
export type PhoneContactsState = (typeof PHONE_CONTACTS)[keyof typeof PHONE_CONTACTS];

export interface PhoneContactsDTO {
  state: PhoneContactsState;
  count: number;
}

/** Meta sends a Business app's contacts over hours; after a day what came is what there is (Q22). */
export const CONTACTS_ARRIVE_WITHIN_MS = 24 * 3_600_000;

/** The phone's contacts line (R7, D7), or null for a shop without a Business app number. */
export function phoneContactsLine(sync: WhatsAppContactSyncDTO | null, count: number, now: Date): PhoneContactsDTO | null {
  if (!sync?.coexistence) return null;
  if (!sync.syncStartedAt) return { state: sync.settingUp ? PHONE_CONTACTS.ARRIVING : PHONE_CONTACTS.NOT_SHARED, count };
  if (now.getTime() - sync.syncStartedAt.getTime() < CONTACTS_ARRIVE_WITHIN_MS) return { state: PHONE_CONTACTS.ARRIVING, count };
  return { state: count > 0 ? PHONE_CONTACTS.ARRIVED : PHONE_CONTACTS.NOT_SHARED, count };
}
