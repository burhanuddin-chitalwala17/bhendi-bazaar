import { notFound } from "next/navigation";

import { requireOrgMember } from "@/lib/org-auth";
import { PageHeader } from "@/components/shared/page-shell";
import { EmptyState } from "@/components/shared/states/EmptyState";
import { QrCode } from "@/components/shared/qr-code";
import { StatusHandoff } from "@/components/social/status-handoff";
import { STATUS_HANDOFF_COPY as C } from "@/components/social/social-copy";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { statusHandoffService } from "@server/social/status-handoff.service";
import { POST_DESTINATION_STATE, STATUS_NOT_DUE_STATES } from "@server/social/post.types";
import { NotFoundError } from "@server/shared/domain-error";
import { appUrl } from "@server/shared/app-url";
import { ROUTES } from "@server/shared/routes";

export const metadata = {
  title: ORG_PAGE_TITLES.postStatus,
  robots: { index: false, follow: false },
};

/** Where a "Your Status is ready to post" email leads (whatsapp-status-kit D3): the handoff, full page at every width. */
export default async function StatusHandoffPage({ params }: { params: Promise<{ orgId: string; postId: string }> }) {
  const { orgId, postId } = await params;
  const scope = await requireOrgMember(orgId);
  let handoff;
  try {
    handoff = await statusHandoffService.page(scope.orgId, postId);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const home = ROUTES.org.home(scope.orgId);
  const { state } = handoff.status;
  const settled = state === POST_DESTINATION_STATE.PUBLISHED || state === POST_DESTINATION_STATE.SKIPPED;
  const notDue = STATUS_NOT_DUE_STATES.includes(state);
  // Failed, cancelled or a draft: no handoff is coming, so there is nothing here to promise (Q16).
  if (!notDue && !settled && state !== POST_DESTINATION_STATE.READY) notFound();

  // Journey 2: every Status still Ready, this one's place among them, and the next to go to.
  const queue = handoff.readyPostIds;
  const at = queue.indexOf(postId);
  const others = queue.filter((id) => id !== postId);
  const next = at >= 0 ? (queue[at + 1] ?? others[0]) : others[0];

  return (
    <div className="space-y-6">
      <PageHeader help="channels" title={C.title} description={C.description} />
      {state === POST_DESTINATION_STATE.READY || settled ? (
        <StatusHandoff
          orgId={scope.orgId}
          handoff={handoff}
          qr={<QrCode text={`${appUrl()}${ROUTES.org.postStatus(scope.orgId, postId)}`} label={C.qrLabel} className="w-full" />}
          step={at >= 0 && queue.length > 1 ? { at: at + 1, of: queue.length } : null}
          nextHref={next ? ROUTES.org.postStatus(scope.orgId, next) : null}
          homeHref={home}
        />
      ) : (
        <EmptyState title={C.notReadyTitle} description={C.notReadyDescription} action={{ label: C.backToHome, href: home }} />
      )}
    </div>
  );
}
