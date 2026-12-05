import { audienceService } from "@server/audience/audience.service";
import { CONSENT_CHANNEL } from "@server/audience/consent.types";
import { NotFoundError } from "@server/shared/domain-error";
import { prisma } from "@server/shared/prisma";
import { CAMPAIGNS_COPY, SKIP_REASON, TOUCH_CHANNEL, type EmailAdmission } from "./campaigns.types";
import { marketingTouchRepository } from "./marketing-touch.repository";
import { istWindowStarts, SKIP_FOR_MAY, withinHowOften } from "./messaging-rules";
import { messagingSettingsService } from "./messaging-settings.service";

/** The email side of the how-often rule (notification-hub/hub-marketing D2): the same lock, the same touches. */
export const marketingEmailService = {
  /**
   * Admits one marketing email to the shop's contact: email consent, then the how-often rule under the
   * buyer's lock, counting a touch. A repeated `sourceRef` is admitted again without a second touch, so a
   * retried send is the same email.
   */
  async admit(orgId: string, contactId: string, sourceRef: string, now: Date = new Date()): Promise<EmailAdmission> {
    return prisma.$transaction(async (tx) => {
      if (!(await audienceService.isShopContact(orgId, contactId, tx))) throw new NotFoundError(CAMPAIGNS_COPY.contactNotFound);
      const may = await audienceService.may(orgId, contactId, CONSENT_CHANNEL.EMAIL, tx);
      if (!may.yes) return { admitted: false, reason: SKIP_FOR_MAY[may.reason] };
      const to = await audienceService.emailAddress(orgId, contactId, tx);
      if (!to) return { admitted: false, reason: SKIP_REASON.NO_CHANNEL };

      await marketingTouchRepository.lock(tx, orgId, contactId);
      if (await marketingTouchRepository.recorded(tx, orgId, contactId, TOUCH_CHANNEL.EMAIL, sourceRef)) return { admitted: true, to };
      const settings = await messagingSettingsService.get(orgId, tx);
      const counts = await marketingTouchRepository.counts(orgId, contactId, istWindowStarts(now), tx);
      if (!withinHowOften(counts, settings)) return { admitted: false, reason: SKIP_REASON.HOW_OFTEN };
      await marketingTouchRepository.record(tx, { orgId, contactId, channel: TOUCH_CHANNEL.EMAIL, sourceRef, at: now });
      return { admitted: true, to };
    });
  },
};
