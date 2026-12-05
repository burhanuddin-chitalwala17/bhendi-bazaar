import type { Prisma } from "@prisma/client";

import { adminOrgService } from "@server/catalog/org.service";
import { whatsappStoreNumber } from "@server/channels/whatsapp-store-number.service";
import { DomainError, NotFoundError } from "@server/shared/domain-error";
import { prisma } from "@server/shared/prisma";
import { answerMay, nextConsent } from "./consent-rules";
import { consentRepository } from "./consent.repository";
import { contactRepository } from "./contact.repository";
import { backInStockRepository } from "./back-in-stock.repository";
import { bsuidHash, isE164, phoneHash } from "./phone-hash";
import { FORGET_LOCK_TIMEOUT_MS, stopMarkerRepository } from "./stop-marker.repository";
import {
  CONSENT_CHANGE,
  CONSENT_CHANNEL,
  PLATFORM_SENDER,
  type BackInStockRequestInput,
  type ChatConsentDTO,
  type ConsentChange,
  type ConsentChangeInput,
  type ConsentChangeResult,
  type ConsentChannel,
  type ConsentHistoryEntryDTO,
  type ForgetResult,
  type MayAnswer,
  type PersonRef,
  type Sender,
} from "./consent.types";

const CONTACT_NOT_FOUND = "Contact not found";
/** Q10: consent history is kept three years after its last change. */
export const RETENTION_YEARS = 3;
const RETENTION_BATCH = 1_000;
const RETENTION_PAUSE_MS = 200;

async function change(input: ConsentChangeInput, kind: ConsentChange, tx: Prisma.TransactionClient): Promise<ConsentChangeResult> {
  const orgId = await contactRepository.orgOf(input.contactId, tx);
  // A shop records consent only on its own contacts (R1); another shop's id reads as not found.
  if (!orgId || (input.sender !== PLATFORM_SENDER && input.sender !== orgId)) throw new NotFoundError(CONTACT_NOT_FOUND);

  await consentRepository.lock(tx, input.contactId, input.sender, input.channel);
  const current = await consentRepository.stateOf(tx, input.contactId, input.sender, input.channel);
  const next = nextConsent(current, kind, input.source);
  if (!next) return { changed: false, state: current };

  await consentRepository.append(tx, { ...input, change: kind, state: next, at: new Date() });
  return { changed: true, state: next };
}

const present = (...values: (string | null | undefined)[]): string[] => [...new Set(values.filter((v): v is string => !!v))];

const inTransaction = <T>(tx: Prisma.TransactionClient | undefined, run: (tx: Prisma.TransactionClient) => Promise<T>) =>
  tx ? run(tx) : prisma.$transaction(run);

/** Consent: who may be sent marketing, by whom, on which channel, and the proof (social-selling/consent-core). */
export const audienceService = {
  /**
   * Keeps a buyer's "Tell me when it's back" for notification-hub's alert (product-answers D5). The caller has
   * checked the product is the shop's. Answers whether it was new; a second tap keeps the first.
   */
  async recordBackInStockRequest(input: BackInStockRequestInput): Promise<boolean> {
    const { evidence, ...request } = input;
    return await backInStockRepository.record({ ...request, consentEvidence: { messageId: evidence.messageId, at: evidence.at.toISOString() } });
  },

  /** The shop's opted-in contacts these numbers and emails name, a page at a time (demand-alerts D2). */
  async contactsReached(orgId: string, keys: { phones: string[]; emails: string[] }, afterId: string | null, take: number): Promise<string[]> {
    return await contactRepository.idsReachedPage(orgId, keys, afterId, take);
  },

  /** How many of the shop's opted-in contacts these numbers and emails name: "for your <n> wishlisters" (demand-alerts D4). */
  async countReached(orgId: string, keys: { phones: string[]; emails: string[] }): Promise<number> {
    return await contactRepository.countReached(orgId, keys);
  },

  /** Each contact's number (E.164) and lower-cased email, to match a buyer's order to an alert (demand-alerts Q20). */
  async reachOfContacts(orgId: string, contactIds: string[]): Promise<Map<string, { phone: string | null; email: string | null }>> {
    const rows = await contactRepository.reachOf(orgId, contactIds);
    return new Map(rows.map((r) => [r.id, { phone: r.phoneE164, email: r.email?.trim().toLowerCase() ?? null }]));
  },

  /** Who asked "Tell me when it's back" for this product, a page at a time (demand-alerts D2). */
  async backInStockAskers(orgId: string, productId: string, afterId: string | null, take: number) {
    return await backInStockRepository.askersPage(orgId, productId, afterId, take);
  },

  /** A person Meta asked us to forget: their back-in-stock requests in every shop (meta-foundation R7). */
  async forgetRequests(platform: string, personKey: string): Promise<number> {
    return await backInStockRepository.forgetPerson(platform, personKey);
  },

  /**
   * The question every sender asks before marketing (D2). Pass the send's transaction, so a STOP
   * committed before it is seen.
   */
  async may(sender: Sender, contactId: string, channel: ConsentChannel, tx?: Prisma.TransactionClient): Promise<MayAnswer> {
    const found = await contactRepository.reachWithConsent(contactId, sender, channel, tx);
    return answerMay(found?.contact ?? null, sender, channel, found?.state ?? null);
  },

  /** An opt-in from checkout, the store page, a chat or a first offer. An upload never revives a STOP (R5). */
  async recordOptIn(input: ConsentChangeInput, tx?: Prisma.TransactionClient): Promise<ConsentChangeResult> {
    return inTransaction(tx, (t) => change(input, CONSENT_CHANGE.OPT_IN, t));
  },

  /** A STOP from a chat, a first offer's button or an email link. Takes effect on commit (Q9). */
  async recordStop(input: ConsentChangeInput, tx?: Prisma.TransactionClient): Promise<ConsentChangeResult> {
    return inTransaction(tx, (t) => change(input, CONSENT_CHANGE.STOP, t));
  },

  /** A contact's consent history as its shop reads it, newest first (ux.md: History). */
  async history(orgId: string, contactId: string, limit?: number): Promise<ConsentHistoryEntryDTO[]> {
    if ((await contactRepository.orgOf(contactId)) !== orgId) throw new NotFoundError(CONTACT_NOT_FOUND);
    return consentRepository.historyFor(orgId, contactId, limit);
  },

  /** Whether the contact is this shop's own (R1): a sender writes nothing about another shop's. */
  async isShopContact(orgId: string, contactId: string, tx?: Prisma.TransactionClient): Promise<boolean> {
    return (await contactRepository.orgOf(contactId, tx)) === orgId;
  },

  /** What the store page's "Get offers on WhatsApp" pre-fills (Q10): the opt-in word and the shop's code, read back by `readKeyword`. */
  storeButtonText(shopCode: string): string {
    return `YES ${shopCode}`;
  },

  /**
   * The store page's "Get offers on WhatsApp" (audience D2, Q10): the shop's connected number as `wa.me` digits and
   * the text to pre-fill, or null while no number is connected.
   */
  async storeButton(orgId: string): Promise<{ digits: string; text: string } | null> {
    const digits = await whatsappStoreNumber.digitsFor(orgId);
    if (!digits) return null;
    const [org] = await adminOrgService.summariesFor([orgId]);
    return org ? { digits, text: this.storeButtonText(org.code) } : null;
  },

  /** The contact's language (`CONTACT_LANGUAGE`), or null when it is not the shop's. */
  async languageOf(orgId: string, contactId: string, db?: Prisma.TransactionClient): Promise<string | null> {
    return contactRepository.languageOf(orgId, contactId, db);
  },

  /** The shop's contact a WhatsApp chat is with, without making one (inbox-whatsapp Q13); null when the shop has none. */
  async contactForChat(orgId: string, person: { bsuid: string | null; phoneE164: string | null }): Promise<string | null> {
    return contactRepository.idForChat(orgId, person);
  },

  /** The chat's buyer's WhatsApp offers state with this shop and since when (inbox-core Q30); Not yet without a contact. */
  async whatsAppConsentForChat(orgId: string, person: { bsuid: string | null; phoneE164: string | null }): Promise<ChatConsentDTO> {
    const contactId = await contactRepository.idForChat(orgId, person);
    const standing = contactId ? await consentRepository.standing(contactId, orgId, CONSENT_CHANNEL.WHATSAPP) : null;
    return standing ? { state: standing.state, since: standing.since.toISOString() } : { state: null, since: null };
  },

  /** Where WhatsApp reaches the shop's contact (whatsapp-sending D2); null when it is not the shop's. */
  async whatsAppAddress(orgId: string, contactId: string): Promise<{ phoneE164: string | null; bsuid: string | null } | null> {
    return contactRepository.whatsAppAddress(orgId, contactId);
  },

  /** What each of the shop's contacts is called, for a send's customer-name blank (whatsapp-campaigns Q5). */
  async namesOf(orgId: string, contactIds: string[]): Promise<Map<string, string | null>> {
    return contactRepository.names(orgId, contactIds);
  },

  /** The shop's contact for an order's buyer, by the email the order event names (order-updates D3); null when none. */
  async contactByEmail(orgId: string, email: string): Promise<{ id: string; name: string | null } | null> {
    return contactRepository.byEmail(orgId, email);
  },

  /** Where email reaches the shop's contact (hub-marketing D2); null when it has none or is not the shop's. */
  async emailAddress(orgId: string, contactId: string, tx?: Prisma.TransactionClient): Promise<string | null> {
    return contactRepository.emailAddress(orgId, contactId, tx);
  },

  /**
   * The first offer's once-ever claim (D5, Q11), taken before the send: true only for the one caller
   * that set it, on the shop's own contact with no WhatsApp answer yet.
   */
  async claimFirstOffer(orgId: string, contactId: string, tx?: Prisma.TransactionClient): Promise<boolean> {
    return contactRepository.claimFirstOffer(orgId, contactId, new Date(), tx);
  },

  /** Gives a claim back in the release's transaction when its held first offer is skipped there (Q34). */
  async unclaimFirstOffer(orgId: string, contactId: string, tx?: Prisma.TransactionClient): Promise<void> {
    await contactRepository.unclaimFirstOffer(orgId, contactId, tx);
  },

  /** Whether a claimed first offer may still go, when a send held at the spending limit is released (Q33). */
  async holdsFirstOffer(orgId: string, contactId: string, tx?: Prisma.TransactionClient): Promise<boolean> {
    return contactRepository.holdsFirstOffer(orgId, contactId, tx);
  },

  /**
   * A person's deletion request (D6, Q10): their contact at every shop goes, with its consents and
   * history, and a stop marker per sender that held them is left, so no upload re-adds them. Idempotent.
   */
  async forgetPerson(person: PersonRef): Promise<ForgetResult> {
    if (!person.phoneE164 && !person.bsuid) throw new DomainError("A deletion request names a phone or a WhatsApp id");
    return prisma.$transaction(async (tx) => {
      await stopMarkerRepository.holdAgainstForget(tx, "exclusive");
      // A business-scoped id is one shop's; the phones it leads to find the person at every other shop.
      const first = await contactRepository.findPerson({ phoneE164s: present(person.phoneE164), bsuids: present(person.bsuid) }, tx);
      const contacts = await contactRepository.findPerson({ phoneE164s: present(person.phoneE164, ...first.map((c) => c.phoneE164)), bsuids: present(person.bsuid, ...first.map((c) => c.bsuid)) }, tx);
      if (contacts.length === 0) return { contacts: 0, markers: 0 };
      const ids = contacts.map((c) => c.id);
      const senders = new Set<Sender>([...contacts.map((c) => c.orgId), ...(await consentRepository.sendersFor(tx, ids))]);
      const hashes = [
        ...present(person.phoneE164, ...contacts.map((c) => c.phoneE164)).map(phoneHash),
        ...present(person.bsuid, ...contacts.map((c) => c.bsuid)).map(bsuidHash),
      ];
      const markers = hashes.flatMap((hash) =>
        [...senders].flatMap((sender) => Object.values(CONSENT_CHANNEL).map((channel) => ({ sender, channel, phoneHash: hash }))),
      );
      const left = await stopMarkerRepository.leave(tx, markers, new Date());
      return { contacts: await contactRepository.deleteMany(ids, tx), markers: left };
    }, { timeout: FORGET_LOCK_TIMEOUT_MS });
  },

  /**
   * The phones among these a deletion request removed from this sender: an upload or a phone sync
   * skips them (R8). A number not in E.164 is never marked, so it is not answered. A caller that then adds
   * contacts reads on its transaction after `holdAgainstForget` (Q39).
   */
  async forgottenAmong(sender: Sender, phonesE164: string[], tx?: Prisma.TransactionClient): Promise<Set<string>> {
    const byHash = new Map(phonesE164.filter(isE164).map((phone) => [phoneHash(phone), phone]));
    const marked = await stopMarkerRepository.markedAmong(sender, [...byHash.keys()], tx);
    return new Set([...marked].map((hash) => byHash.get(hash)!));
  },

  /** Whether a deletion request removed this business-scoped id from this sender: a phone sync skips it. */
  async isForgottenBsuid(sender: Sender, bsuid: string): Promise<boolean> {
    return (await stopMarkerRepository.markedAmong(sender, [bsuidHash(bsuid)])).size > 0;
  },

  /** Consent history past three years after its contact's last change, deleted in batches (D6, R8). */
  async retention(now = new Date(), pauseMs = RETENTION_PAUSE_MS): Promise<number> {
    const cutoff = new Date(now);
    cutoff.setUTCFullYear(cutoff.getUTCFullYear() - RETENTION_YEARS);
    let deleted = 0;
    for (;;) {
      const batch = await consentRepository.deleteExpired(cutoff, RETENTION_BATCH);
      deleted += batch;
      if (batch < RETENTION_BATCH) return deleted;
      await new Promise((resolve) => setTimeout(resolve, pauseMs));
    }
  },
};
