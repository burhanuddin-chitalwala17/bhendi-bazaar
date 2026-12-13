import { channelConnectionService } from "@server/channels/channel-connection.service";
import { recordAdminActionIn } from "@server/shared/audit/audit.service";
import { NotFoundError } from "@server/shared/domain-error";
import { prisma } from "@server/shared/prisma";
import {
  AUDIENCE_PAGE_SIZE,
  NUMBER_VIEWED,
  phoneContactsLine,
  type AudienceFiguresDTO,
  type ContactDetailDTO,
  type ContactPageDTO,
  type ContactPageQuery,
  type ContactRowDTO,
  type PhoneContactsDTO,
} from "./audience-view.types";
import { consentRepository } from "./consent.repository";
import { CONSENT_CHANNEL, isConsentState, type ConsentChannel, type ConsentState, type ContactSource } from "./consent.types";
import { contactRepository } from "./contact.repository";

const CONTACT_NOT_FOUND = "Contact not found";
const HISTORY_SHOWN = 10;
const MAX_PAGE_SIZE = 100;

type Row = NonNullable<Awaited<ReturnType<typeof contactRepository.audienceRow>>>;

const stateOn = (consents: Row["consents"], channel: ConsentChannel): ConsentState | null => {
  const state = consents.find((c) => c.channel === channel)?.state;
  return state && isConsentState(state) ? state : null;
};

/** The number leaves only as its last four digits (Q19): the full one is Show's alone. */
const toRow = (row: Row): ContactRowDTO => ({
  id: row.id,
  name: row.name,
  phoneLast4: row.phoneE164 ? row.phoneE164.slice(-4) : null,
  whatsapp: stateOn(row.consents, CONSENT_CHANNEL.WHATSAPP),
  email: stateOn(row.consents, CONSENT_CHANNEL.EMAIL),
  source: row.source as ContactSource,
  removedFromPhone: row.removedFromPhoneAt !== null,
});

/** The Audience page's reads and its one audited reveal (social-selling/audience R1, R6, R7). */
export const audienceView = {
  async figures(orgId: string): Promise<AudienceFiguresDTO> {
    const [whatsapp, email, contacts] = await Promise.all([
      contactRepository.countOptedIn(orgId, CONSENT_CHANNEL.WHATSAPP),
      contactRepository.countOptedIn(orgId, CONSENT_CHANNEL.EMAIL),
      contactRepository.countFor(orgId),
    ]);
    return { whatsapp, email, contacts };
  },

  async page(orgId: string, query: ContactPageQuery): Promise<ContactPageDTO> {
    const pageSize = Math.min(Math.max(1, query.pageSize ?? AUDIENCE_PAGE_SIZE), MAX_PAGE_SIZE);
    const page = Math.max(1, query.page ?? 1);
    const { rows, total } = await contactRepository.audiencePage(orgId, query.chip, query.q, (page - 1) * pageSize, pageSize);
    return { rows: rows.map(toRow), total, page, pageSize };
  },

  /** A contact with its channels and its last ten consent changes, or all of them (consent-core ux: History). */
  async contact(orgId: string, contactId: string, allHistory = false): Promise<ContactDetailDTO> {
    const row = await contactRepository.audienceRow(orgId, contactId);
    if (!row) throw new NotFoundError(CONTACT_NOT_FOUND);
    const history = await consentRepository.historyFor(orgId, contactId, allHistory ? undefined : HISTORY_SHOWN + 1);
    return { ...toRow(row), history: allHistory ? history : history.slice(0, HISTORY_SHOWN), moreHistory: !allHistory && history.length > HISTORY_SHOWN };
  },

  /**
   * Show (A5, Q19): the full number, returned only once its view is in the audit trail. Read and
   * record in one transaction, so a failed record shows nothing.
   */
  async revealNumber(orgId: string, userId: string, contactId: string): Promise<string> {
    return prisma.$transaction(async (tx) => {
      const phone = await contactRepository.phoneOf(orgId, contactId, tx);
      if (!phone) throw new NotFoundError(CONTACT_NOT_FOUND);
      await recordAdminActionIn(tx, { adminId: userId, action: NUMBER_VIEWED, resource: "Contact", resourceId: contactId, metadata: { orgId } });
      return phone;
    });
  },

  /** "Your phone's contacts: 312 arrived" (R7, D7); null for a shop whose number is not on the Business app. */
  async phoneContacts(orgId: string, now = new Date()): Promise<PhoneContactsDTO | null> {
    const sync = await channelConnectionService.whatsAppContactSync(orgId);
    return sync?.coexistence ? phoneContactsLine(sync, await contactRepository.countFromPhone(orgId), now) : null;
  },
};
