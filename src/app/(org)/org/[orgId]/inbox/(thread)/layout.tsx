import { requireOrgMember } from "@/lib/org-auth";
import { INBOX_COPY } from "@/components/inbox/inbox-copy";
import { ListPane } from "@/components/inbox/list-pane";
import { ThreadPaneProvider } from "@/components/inbox/thread-pane";

/** The frame every thread opens in (Q28): the list beside it from lg: stays mounted while the shop moves between chats. */
export default async function InboxThreadsLayout({ children, params }: { children: React.ReactNode; params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const scope = await requireOrgMember(orgId);
  return (
    <ThreadPaneProvider>
      <div className="lg:grid lg:grid-cols-3 lg:gap-6 xl:grid-cols-4">
        <aside aria-label={INBOX_COPY.title} className="hidden self-start lg:sticky lg:top-0 lg:block lg:max-h-screen lg:overflow-y-auto">
          <ListPane orgId={scope.orgId} />
        </aside>
        <div className="min-w-0 lg:col-span-2 xl:col-span-3">{children}</div>
      </div>
    </ThreadPaneProvider>
  );
}
