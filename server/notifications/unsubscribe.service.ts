import { audienceService } from "@server/audience/audience.service";
import { CONSENT_CHANGE, CONSENT_CHANNEL, CONSENT_SOURCE, type Sender } from "@server/audience/consent.types";
import { adminOrgService } from "@server/catalog/org.service";
import { shopDetailsService } from "@server/catalog/shop-details.service";
import { appUrl } from "@server/shared/app-url";
import { NotFoundError } from "@server/shared/domain-error";
import { ROUTES } from "@server/shared/routes";
import { NOTIFICATIONS_COPY } from "./notifications-copy";
import { BRAND_NAME, SUPPORT_INBOX } from "./templates/layout";
import { readUnsubscribe, signUnsubscribe, type UnsubscribeClaim } from "./unsubscribe-token";

/** ux.md: Undo is offered for 30 days after the link's stop. */
export const UNDO_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

/** What the page shows about the shop it names. */
export interface UnsubscribeView {
  shopName: string;
  logoUrl: string | null;
}

export interface UnsubscribeLinks {
  pageUrl: string;
  headers: Record<string, string>;
}

async function shopOf(sender: Sender): Promise<UnsubscribeView> {
  const details = await shopDetailsService.get(sender).catch((e: unknown) => (e instanceof NotFoundError ? null : Promise.reject(e)));
  if (details) return { shopName: details.name, logoUrl: details.logoUrl };
  const [summary] = await adminOrgService.summariesFor([sender]);
  // The stop is recorded whoever the sender is; the page must not call that a failure.
  return { shopName: summary?.name ?? BRAND_NAME, logoUrl: null };
}

const evidenceOf = (claim: UnsubscribeClaim, extra: Record<string, string | boolean>) => ({ issuedAt: new Date(claim.issuedAt).toISOString(), ...extra });

/** A marketing email's one-tap way out (hub-marketing D3, R4): that sender's email consent only. */
export const unsubscribeService = {
  /** The page link for the footer and RFC 8058's headers for the provider. */
  linksFor(sender: Sender, contactId: string): UnsubscribeLinks {
    // Signed per send, so one email's link names one buyer at one shop.
    const token = signUnsubscribe({ sender, contactId });
    const oneClick = `${appUrl()}/api/unsubscribe/${token}`;
    const mailto = `mailto:${SUPPORT_INBOX}?subject=${encodeURIComponent(`${NOTIFICATIONS_COPY.unsubscribe.mailSubject} ${token}`)}`;
    return {
      pageUrl: `${appUrl()}${ROUTES.unsubscribe(token)}`,
      headers: { "List-Unsubscribe": `<${mailto}>, <${oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    };
  },

  /** Records the stop; the same answer when already stopped. Null for a link we did not sign or a contact gone. */
  async stop(token: string, via: "page" | "one-click" = "page"): Promise<UnsubscribeView | null> {
    const claim = readUnsubscribe(token);
    if (!claim) return null;
    try {
      await audienceService.recordStop({ sender: claim.sender, contactId: claim.contactId, channel: claim.channel, source: CONSENT_SOURCE.EMAIL_LINK, evidence: evidenceOf(claim, { via }) });
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
    return shopOf(claim.sender);
  },

  /** Opts back in only while the latest email change is this link's stop, within 30 days (D3, Q4). */
  async undo(token: string, now = new Date()): Promise<UnsubscribeView | null> {
    const claim = readUnsubscribe(token);
    if (!claim) return null;
    let history;
    try {
      history = await audienceService.history(claim.sender, claim.contactId);
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
    const last = history.find((entry) => entry.channel === CONSENT_CHANNEL.EMAIL);
    if (!last || last.change !== CONSENT_CHANGE.STOP || last.source !== CONSENT_SOURCE.EMAIL_LINK) return null;
    if (now.getTime() - last.at.getTime() > UNDO_WINDOW_MS) return null;
    await audienceService.recordOptIn({ sender: claim.sender, contactId: claim.contactId, channel: claim.channel, source: CONSENT_SOURCE.EMAIL_LINK, evidence: evidenceOf(claim, { undo: true }) });
    return shopOf(claim.sender);
  },

  /** The shop as a marketing email's footer names it. */
  viewOf: shopOf,

  /** For the page Undo lands on: whether the latest email change is this link's undo, and the shop it names. */
  async undone(token: string): Promise<{ undone: boolean; view: UnsubscribeView | null } | null> {
    const claim = readUnsubscribe(token);
    if (!claim) return null;
    const history = await audienceService.history(claim.sender, claim.contactId).catch((e: unknown) => (e instanceof NotFoundError ? null : Promise.reject(e)));
    const last = history?.find((entry) => entry.channel === CONSENT_CHANNEL.EMAIL);
    const evidence = last?.evidence;
    const undone =
      last?.change === CONSENT_CHANGE.OPT_IN && last.source === CONSENT_SOURCE.EMAIL_LINK && typeof evidence === "object" && evidence !== null && !Array.isArray(evidence) && evidence.undo === true;
    return { undone, view: await shopOf(claim.sender) };
  },
};
