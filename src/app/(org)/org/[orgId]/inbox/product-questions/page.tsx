import { redirect } from "next/navigation";

import { requireOrgMember } from "@/lib/org-auth";
import { PageHeader } from "@/components/shared/page-shell";
import { EmptyState } from "@/components/shared/states/EmptyState";
import { ErrorState } from "@/components/shared/states/ErrorState";
import { ConversationRow } from "@/components/inbox/conversation-row";
import { INBOX_COPY } from "@/components/inbox/inbox-copy";
import { autoRepliesDAL } from "@/data-access-layer/org/auto-replies.dal";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { ROUTES } from "@server/shared/routes";

export const metadata = { title: ORG_PAGE_TITLES.inboxProductQuestions, robots: { index: false, follow: false } };

const COPY = INBOX_COPY.productStrip;

/** The strip's "need you" (product-answers ux.md "Daily strip", R7): yesterday's product questions not answered automatically. */
export default async function ProductQuestionsPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const scope = await requireOrgMember(orgId);
  // The Inbox carries the plan's lock and says why.
  if (!scope.features.socialSelling) redirect(ROUTES.org.inbox(scope.orgId));

  const rows = await autoRepliesDAL.productQuestionsNeedingYou(scope.orgId);
  const back = ROUTES.org.inbox(scope.orgId);

  return (
    <div className="space-y-4">
      <PageHeader help="inbox" back={{ href: back, label: COPY.back }} title={COPY.listTitle} description={COPY.listLine} />
      {rows === null ? (
        <ErrorState description={COPY.listError} action={{ label: INBOX_COPY.tryAgain, href: ROUTES.org.inboxProductQuestions(scope.orgId) }} />
      ) : rows.length === 0 ? (
        <EmptyState title={COPY.listEmpty} description={COPY.listLine} action={{ label: COPY.back, href: back }} />
      ) : (
        <ul>
          {rows.map((row) => (
            <li key={row.id}>
              <ConversationRow orgId={scope.orgId} row={row} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
