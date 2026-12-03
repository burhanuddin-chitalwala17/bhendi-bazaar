import { StatsCard } from "@/components/shared/stats-card";
import type { CampaignReportDTO, ReasonedCount } from "@server/campaigns/campaign.types";
import { CAMPAIGNS_UI_COPY } from "./campaigns-copy";

const reasons = (count: ReasonedCount): string | undefined =>
  Object.entries(count.byReason)
    .sort(([, a], [, b]) => b - a)
    .map(([reason, n]) => `${n} ${CAMPAIGNS_UI_COPY.reasons[reason] ?? reason}`)
    .join(" · ") || undefined;

/** The report's figures, each with its reasons (R6, Q14, ux.md journey 5). Button taps wait for the port (Q22). */
export function CampaignReport({ report }: { report: CampaignReportDTO }) {
  const copy = CAMPAIGNS_UI_COPY.figures;
  const [mostReason, mostCount] = Object.entries(report.failed.byReason).sort(([, a], [, b]) => b - a)[0] ?? [];
  return (
    <div className="space-y-3">
      {mostReason && mostCount !== undefined && report.failed.total * 10 >= report.sent && (
        <p role="status" className="text-small text-warning">
          {CAMPAIGNS_UI_COPY.mostFailed(report.failed.total, CAMPAIGNS_UI_COPY.reasons[mostReason] ?? mostReason)}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatsCard title={copy.sent} value={report.sent} />
        <StatsCard title={copy.delivered} value={report.delivered} />
        <StatsCard title={copy.read} value={report.read} />
        <StatsCard title={copy.failed} value={report.failed.total} description={reasons(report.failed)} />
        <StatsCard title={copy.skipped} value={report.skipped.total} description={reasons(report.skipped)} />
        <StatsCard title={copy.notSent} value={report.notSent.total} description={reasons(report.notSent)} />
        <StatsCard title={copy.cost} value={CAMPAIGNS_UI_COPY.costValue(report.costPaise)} />
      </div>
    </div>
  );
}
