import { notFound, redirect } from "next/navigation";

import { requireOrgMember } from "@/lib/org-auth";
import { PageHeader } from "@/components/shared/page-shell";
import { ThreadView } from "@/components/inbox/thread-view";
import { PLATFORM_NAME, THREAD_COPY } from "@/components/inbox/inbox-copy";
import { ThreadPaneMark } from "@/components/inbox/thread-pane";
import { ThreadPost } from "@/components/inbox/thread-post";
import { personOf } from "@/components/inbox/inbox-format";
import { inboxDAL } from "@/data-access-layer/org/inbox.dal";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { ROUTES } from "@server/shared/routes";
import { CONVERSATION_KIND } from "@server/inbox/inbox.types";

export const metadata = {
  title: ORG_PAGE_TITLES.inboxThread,
  robots: { index: false, follow: false },
};

/** One conversation (inbox-core ux.md "Thread"): its own page on a phone, beside its tab's list from lg: (Q28, the layout). */
export default async function InboxThreadPage({
  params,
}: {
  params: Promise<{ orgId: string; conversationId: string }>;
}) {
  const { orgId, conversationId } = await params;
  const scope = await requireOrgMember(orgId);
  // The list carries the lock and says why; a thread has nothing to show without the plan.
  if (!scope.features.socialSelling) redirect(ROUTES.org.inbox(scope.orgId));

  const thread = await inboxDAL.thread(scope.orgId, conversationId);
  if (!thread) notFound();
  const [names, share, requests, details, post] = await Promise.all([
    inboxDAL.memberNames(scope.orgId),
    inboxDAL.shareOf(scope.orgId, conversationId),
    inboxDAL.shareableRequests(scope.orgId),
    inboxDAL.details(scope.orgId, conversationId),
    inboxDAL.post(scope.orgId, thread.conversation),
  ]);
  const { conversation } = thread;

  return (
    <>
      <ThreadPaneMark platform={conversation.platform} />
      <ThreadView
        orgId={scope.orgId}
        memberId={scope.userId}
        initial={thread}
        names={names}
        share={share}
        requests={requests}
        details={details}
        top={
          conversation.kind === CONVERSATION_KIND.COMMENT ? (
            <ThreadPost
              orgId={scope.orgId}
              platform={conversation.platform}
              post={post}
            />
          ) : null
        }
        header={
          <PageHeader
            help="inbox"
            back={{
              href: ROUTES.org.inbox(scope.orgId, conversation.platform),
              label: THREAD_COPY.back,
            }}
            title={personOf(conversation)}
            description={PLATFORM_NAME[conversation.platform]}
          />
        }
      />
    </>
  );
}
