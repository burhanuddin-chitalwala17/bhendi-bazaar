import { campaignRepository, type CampaignRow } from "./campaign.repository";
import { RECIPIENT_STATE, type CampaignReportDTO, type ReasonedCount } from "./campaign.types";
import { WA_SEND_STATE } from "./campaigns.types";
import { whatsAppSendRepository } from "./whatsapp-send.repository";

const add = (into: ReasonedCount, reason: string | null, count: number) => {
  into.total += count;
  if (reason) into.byReason[reason] = (into.byReason[reason] ?? 0) + count;
};

/**
 * A campaign's report (whatsapp-campaigns R6, D5): who went from the recipients, what Meta said of each from its send.
 * A send's FAILED moves it from delivered to failed, never out of sent: it did go to WhatsApp.
 */
export const campaignReportService = {
  async of(campaign: CampaignRow): Promise<CampaignReportDTO> {
    const [recipients, sends, held] = await Promise.all([
      campaignRepository.recipientCounts(campaign.id),
      whatsAppSendRepository.statusesOf(campaign.orgId, `campaign:${campaign.id}`),
      campaignRepository.heldSends(campaign.id),
    ]);
    const released = await whatsAppSendRepository.released(campaign.orgId, held.map((h) => h.sendId));
    const report: CampaignReportDTO = {
      confirmed: campaign.confirmedCount ?? 0,
      sent: 0,
      delivered: 0,
      read: 0,
      failed: { total: 0, byReason: {} },
      skipped: { total: 0, byReason: {} },
      notSent: { total: 0, byReason: {} },
      pending: 0,
      costPaise: 0,
    };
    for (const r of recipients) {
      if (r.state === RECIPIENT_STATE.SENT) report.sent += r.count;
      else if (r.state === RECIPIENT_STATE.PENDING) report.pending += r.count;
      else if (r.state === RECIPIENT_STATE.SKIPPED) add(report.skipped, r.reason, r.count);
      else if (r.state === RECIPIENT_STATE.NOT_SENT) add(report.notSent, r.reason, r.count);
      else if (r.state === RECIPIENT_STATE.FAILED) add(report.failed, r.reason, r.count);
    }
    // A hold Send held released went after all: it is sent, no longer skipped.
    for (const h of held) {
      if (!released.has(h.sendId)) continue;
      add(report.skipped, h.reason, -1);
      if (report.skipped.byReason[h.reason] === 0) delete report.skipped.byReason[h.reason];
      report.sent += 1;
    }
    for (const s of sends) {
      report.costPaise += s.actualPaise;
      if (s.state === WA_SEND_STATE.DELIVERED || s.state === WA_SEND_STATE.READ) report.delivered += s.count;
      if (s.state === WA_SEND_STATE.READ) report.read += s.count;
      if (s.state === WA_SEND_STATE.FAILED) add(report.failed, s.failReason, s.count);
    }
    return report;
  },
};
