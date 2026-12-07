import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/format";
import { TEMPLATE_STATUS, type TemplateDTO } from "@server/campaigns/campaigns.types";
import { ROUTES } from "@server/shared/routes";
import { MESSAGING_COPY } from "./messaging-copy";
import { groupTemplates, priceLine, starterProgress, statusLine } from "./messaging-view";
import { ArchiveTemplateButton } from "./archive-template-button";

const COPY = MESSAGING_COPY.templates;

function TemplateRow({ orgId, t }: { orgId: string; t: TemplateDTO }) {
  const rejected = t.status === TEMPLATE_STATUS.REJECTED;
  return (
    <li className="space-y-2 rounded-card border border-border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 break-words font-medium">{t.name}</span>
        <Badge variant="outline">{COPY.language[t.language]}</Badge>
        {t.starterKey && <Badge variant="secondary">{COPY.starter}</Badge>}
      </div>
      <p className={rejected ? "text-small text-destructive" : "text-small"}>{statusLine(t)}</p>
      <p className="text-small text-muted-foreground">{priceLine(t)}</p>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant={rejected ? "default" : "outline"} size="sm" className="min-h-11">
          <Link href={ROUTES.org.newMessageTemplate(orgId, t.id)}>{rejected ? COPY.editAndResubmit : COPY.copyAndEdit}</Link>
        </Button>
        {!t.starterKey && <ArchiveTemplateButton orgId={orgId} id={t.id} />}
      </div>
    </li>
  );
}

/** The templates list (ux.md "State matrix — Templates"): grouped by purpose, each with its verdict and price. */
export function TemplateList({ orgId, templates }: { orgId: string; templates: TemplateDTO[] }) {
  const progress = starterProgress(templates);
  const { groups, archived } = groupTemplates(templates);
  return (
    <div className="space-y-6">
      {progress && (
        <p className="rounded-card border border-border bg-muted/40 p-3 text-small" role="status">
          {COPY.submitting(formatCount(progress.done), formatCount(progress.total))}
        </p>
      )}
      {groups.length === 0 && <p className="text-small text-muted-foreground">{COPY.empty}</p>}
      {groups.map((g) => (
        <section key={g.category} className="space-y-2" aria-labelledby={`group-${g.category}`}>
          <h2 id={`group-${g.category}`} className="text-body font-semibold">{COPY.groups[g.category]}</h2>
          <ul className="space-y-2">
            {g.items.map((t) => <TemplateRow key={t.id} orgId={orgId} t={t} />)}
          </ul>
        </section>
      ))}
      {archived.length > 0 && (
        <details className="space-y-2">
          <summary className="min-h-11 cursor-pointer text-small text-muted-foreground">{COPY.archived(formatCount(archived.length))}</summary>
          <ul className="space-y-2">
            {archived.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-border p-3">
                <span className="min-w-0 break-words text-small">{t.name}</span>
                <Button asChild variant="outline" size="sm" className="min-h-11">
                  <Link href={ROUTES.org.newMessageTemplate(orgId, t.id)}>{COPY.restore}</Link>
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
