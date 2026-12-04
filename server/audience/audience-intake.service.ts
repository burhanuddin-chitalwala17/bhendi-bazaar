import { adminOrgService } from "@server/catalog/org.service";
import { socialOwners } from "@server/channels/social-owners.service";
import { inboxRead } from "@server/inbox/inbox-read.service";
import { inboxSendService } from "@server/inbox/inbox-send.service";
import { normalizePhone } from "@server/shared/phone";
import { prisma } from "@server/shared/prisma";
import type { FactOf, FactPlatform } from "@server/shared/social-events/facts";
import { PermanentFactError } from "@server/shared/social-events/sinks";
import { audienceService } from "./audience.service";
import { carriesShopCode, CONSENT_REPLY_COPY, KEYWORD, LANGUAGE_OF, languageOfText, readKeyword, type Keyword } from "./consent-keywords";
import { consentRepository } from "./consent.repository";
import { contactRepository } from "./contact.repository";
import { FORGET_LOCK_TIMEOUT_MS, stopMarkerRepository } from "./stop-marker.repository";
import {
  CONSENT_CHANNEL,
  CONSENT_SOURCE,
  CONSENT_STATE,
  CONTACT_LANGUAGE,
  CONTACT_SOURCE,
  type ConsentChangeResult,
  type ContactLanguage,
} from "./consent.types";
import { FIRST_OFFER_ANSWER, parseFirstOfferPayload } from "./first-offer";

/**
 * Chat keywords and the phone book into consent (social-selling consent-core D3, D4). Each fact is handled
 * on its own and is idempotent on its message or phone, since a drain may hand it again.
 */

const WHATSAPP: FactPlatform = "whatsapp";

type Inbound = FactOf<"inbound-message">;
type ContactChange = FactOf<"contact-change">;

interface Shop {
  orgId: string;
  name: string;
  code: string;
}

async function shopsOf(facts: ReadonlyArray<{ connectionId: string }>): Promise<(connectionId: string) => Shop> {
  const owners = await socialOwners.of(facts.map((f) => f.connectionId));
  const orgs = new Map((await adminOrgService.summariesFor([...new Set([...owners.values()].map((o) => o.orgId))])).map((o) => [o.id, o]));
  return (connectionId) => {
    const org = orgs.get(owners.get(connectionId)?.orgId ?? "");
    if (!org) throw new PermanentFactError("A fact names a connection that does not exist");
    return { orgId: org.id, name: org.name, code: org.code };
  };
}

/** What a message asks: a keyword, or a first offer's button pressed on this shop's own contact. */
type Ask = { keyword: Keyword; firstOfferContactId: string | null; fromStoreButton: boolean };

function askOf(fact: Inbound, shop: Shop): Ask | null {
  const pressed = fact.buttonPayload ? parseFirstOfferPayload(fact.buttonPayload) : null;
  if (pressed) {
    return { keyword: pressed.answer === FIRST_OFFER_ANSWER.YES ? KEYWORD.OPT_IN : KEYWORD.STOP, firstOfferContactId: pressed.contactId, fromStoreButton: false };
  }
  const keyword = readKeyword(fact.text, shop.code);
  return keyword ? { keyword, firstOfferContactId: null, fromStoreButton: keyword === KEYWORD.OPT_IN && carriesShopCode(fact.text, shop.code) } : null;
}

type Outcome = { language: ContactLanguage; reply: "optedIn" | "stopped" | "language" } | null;

/**
 * One message's change, in one transaction under each consent's lock, idempotent on the message id. A person
 * the shop holds as two contacts (by id, and by number) changes on both, so a STOP leaves neither opted in.
 */
async function apply(fact: Inbound, shop: Shop, ask: Ask): Promise<Outcome> {
  const person = { bsuid: fact.personScopedId, phoneE164: fact.personPhone };
  return prisma.$transaction(async (tx) => {
    let contacts: { id: string; language: string }[];
    if (ask.firstOfferContactId) {
      const language = await contactRepository.languageOf(shop.orgId, ask.firstOfferContactId, tx);
      if (!language) return null;
      contacts = [{ id: ask.firstOfferContactId, language }];
    } else {
      contacts = await contactRepository.forChat(shop.orgId, person, tx);
    }

    const language = LANGUAGE_OF[ask.keyword];
    if (language) {
      // A language is a setting of a known contact; a stranger's HINDI makes no contact (Q18).
      let changed = false;
      for (const c of contacts) changed = (await contactRepository.setLanguage(shop.orgId, c.id, language, fact.occurredAt, tx)) || changed;
      return changed ? { language, reply: "language" } : null;
    }

    // A STOP from a stranger is kept too, so no later upload can opt them in (R5, Q18).
    if (contacts.length === 0) {
      contacts = [await contactRepository.createFromChat(shop.orgId, { ...person, name: fact.personName, language: languageOfText(fact.text), source: ask.fromStoreButton ? CONTACT_SOURCE.STORE_BUTTON : CONTACT_SOURCE.CHAT }, tx)];
    }
    let state: ConsentChangeResult["state"] = null;
    for (const contact of contacts) {
      await consentRepository.lock(tx, contact.id, shop.orgId, CONSENT_CHANNEL.WHATSAPP);
      if (await consentRepository.recordedFromMessage(tx, contact.id, shop.orgId, fact.messageId)) continue;
      const input = {
        sender: shop.orgId,
        contactId: contact.id,
        channel: CONSENT_CHANNEL.WHATSAPP,
        source: ask.firstOfferContactId ? CONSENT_SOURCE.FIRST_OFFER : ask.fromStoreButton ? CONSENT_SOURCE.STORE_BUTTON : CONSENT_SOURCE.CHAT_KEYWORD,
        evidence: ask.firstOfferContactId
          ? { messageId: fact.messageId, button: ask.keyword === KEYWORD.OPT_IN ? FIRST_OFFER_ANSWER.YES : FIRST_OFFER_ANSWER.STOP }
          : { messageId: fact.messageId, text: fact.text ?? "" },
      };
      const result = ask.keyword === KEYWORD.OPT_IN ? await audienceService.recordOptIn(input, tx) : await audienceService.recordStop(input, tx);
      if (result.changed) state = result.state;
    }
    if (!state) return null;
    return { language: contacts[0].language as ContactLanguage, reply: state === CONSENT_STATE.OPTED_IN ? "optedIn" : "stopped" };
  });
}

/** The one free confirming reply (Q5): if it fails, the change stands and the failure is logged. */
async function confirm(fact: Inbound, shop: Shop, outcome: NonNullable<Outcome>): Promise<void> {
  const copy = CONSENT_REPLY_COPY[outcome.language] ?? CONSENT_REPLY_COPY[CONTACT_LANGUAGE.EN];
  try {
    await inboxSendService.sendAutomaticToPerson({
      orgId: shop.orgId,
      platform: fact.platform,
      personKey: fact.personKey,
      key: `consent:${fact.messageId}`,
      text: copy[outcome.reply](shop.name),
    });
  } catch (error) {
    console.error(JSON.stringify({ scope: "audience.consent-reply", orgId: shop.orgId, messageId: fact.messageId, error: error instanceof Error ? error.message : String(error) }));
  }
}

/** A phone-book removal (Q1), under the consent lock a keyword takes, so a YES landing at once keeps the contact. */
async function removeFromPhone(orgId: string, phoneE164: string, at: Date): Promise<void> {
  const contact = await contactRepository.idByPhone(orgId, phoneE164);
  if (!contact) return;
  const talked = await inboxRead.hasConversationWith(orgId, WHATSAPP, { phoneE164, personKey: contact.bsuid });
  await prisma.$transaction(async (tx) => {
    await consentRepository.lock(tx, contact.id, orgId, CONSENT_CHANNEL.WHATSAPP);
    if (!talked && (await contactRepository.deleteIfUnused(contact.id, tx))) return;
    await contactRepository.markRemovedFromPhone(contact.id, at, tx);
  });
}

export const audienceIntake = {
  /** A buyer's own WhatsApp message: YES, STOP, HINDI and their kin, or a first offer's button (D3, Q5, Q9). */
  async keywords(facts: ReadonlyArray<Inbound>): Promise<void> {
    const whatsapp = facts.filter((f) => f.platform === WHATSAPP);
    if (whatsapp.length === 0) return;
    const shopOf = await shopsOf(whatsapp);
    for (const fact of whatsapp) {
      const shop = shopOf(fact.connectionId);
      const ask = askOf(fact, shop);
      if (!ask) continue;
      const outcome = await apply(fact, shop, ask);
      if (outcome) await confirm(fact, shop, outcome);
    }
  },

  /** The shop's phone book (D4, Q1, Q12): adds and edits arrive Not yet; a removal keeps anyone with history. */
  async contactChanges(facts: ReadonlyArray<ContactChange>): Promise<void> {
    if (facts.length === 0) return;
    const shopOf = await shopsOf(facts);
    for (const fact of facts) {
      const { orgId } = shopOf(fact.connectionId);
      const phone = normalizePhone(fact.phone);
      if (!phone) continue;
      if (fact.action === "remove") {
        await removeFromPhone(orgId, phone, fact.occurredAt);
        continue;
      }
      // A deletion request's marker keeps a forgotten person out of the phone book (D6), read under its lock (Q39).
      await prisma.$transaction(async (tx) => {
        await stopMarkerRepository.holdAgainstForget(tx, "shared");
        if ((await audienceService.forgottenAmong(orgId, [phone], tx)).size === 0) await contactRepository.syncFromPhone(orgId, phone, fact.name, tx);
      }, { timeout: FORGET_LOCK_TIMEOUT_MS });
    }
  },
};
