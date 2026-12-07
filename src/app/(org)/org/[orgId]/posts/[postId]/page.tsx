import NextImage from "next/image";
import { notFound } from "next/navigation";

import { requireOrgMember } from "@/lib/org-auth";
import { PageHeader } from "@/components/shared/page-shell";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { PostDestinationBadge } from "@/components/social/post-destination-badge";
import { PostDestinationActions, PostMenu, PostPriceNote } from "@/components/social/post-detail-actions";
import { destinationLine, isEditable } from "@/components/social/post-view";
import { DESTINATION_COPY, PLACE_COPY, POST_DETAIL_COPY } from "@/components/social/social-copy";
import { postsDAL } from "@/data-access-layer/org/posts.dal";
import { commentRulesDAL } from "@/data-access-layer/org/comment-rules.dal";
import { CommentActivitySection } from "@/components/automations/comment-activity-section";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { statusMissed } from "@server/social/post-rules";
import { POST_DESTINATION_STATE, POST_STATE } from "@server/social/post.types";
import { NotFoundError } from "@server/shared/domain-error";
import { ROUTES } from "@server/shared/routes";

export const metadata = { title: ORG_PAGE_TITLES.post, robots: { index: false, follow: false } };

/** A post and each of its places (post-composer ux.md "Post detail"; spec R8, R10). */
export default async function PostPage({ params }: { params: Promise<{ orgId: string; postId: string }> }) {
  const { orgId, postId } = await params;
  const scope = await requireOrgMember(orgId);
  let read, context, activity;
  try {
    [read, context, activity] = await Promise.all([postsDAL.detail(scope.orgId, postId), postsDAL.context(scope.orgId), commentRulesDAL.activity(scope.orgId, postId)]);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const { detail, price } = read;
  const { post } = detail;
  const now = new Date();
  // Locked from the first claim (D3): only while every place is untried can it be edited or cancelled.
  const editable = isEditable(post, detail.destinations);
  const first = detail.media[0];
  const priceLine = price ? DESTINATION_COPY.priceLine(price.was, price.now) : null;
  // A held place carries its own Update price and Publish as is; the note is for a post still to go out.
  const held = detail.destinations.some((d) => d.state === POST_DESTINATION_STATE.HELD_PRICE);

  return (
    <div className="space-y-6">
      <PageHeader help="posts"
        title={POST_DETAIL_COPY.title}
        back={{ href: ROUTES.org.posts(scope.orgId), label: POST_DETAIL_COPY.back }}
        actions={
          post.state === POST_STATE.DRAFT ? null : (
            <PostMenu orgId={scope.orgId} postId={post.id} editable={editable} cancellable={editable} />
          )
        }
      />
      <div className="space-y-6 lg:grid lg:grid-cols-2 lg:gap-8 lg:space-y-0">
        <section className="space-y-3">
          {first?.src && (
            <div className="relative aspect-square overflow-hidden rounded-card bg-muted">
              <NextImage src={first.src} alt="" fill sizes="(min-width: 1024px) 480px, 100vw" className="object-cover" />
            </div>
          )}
          <p className="whitespace-pre-line text-body">{post.caption || POST_DETAIL_COPY.noCaption}</p>
          {price && !held && <PostPriceNote orgId={scope.orgId} postId={post.id} price={price} editable={editable} />}
          {detail.products.length > 0 && (
            <p className="text-small text-muted-foreground">
              {POST_DETAIL_COPY.products}: {detail.products.map((p) => p.name).join(", ")}
            </p>
          )}
        </section>
        <section className="space-y-3">
          <SectionHeader title={POST_DETAIL_COPY.destinationsLabel} as="h2" />
          <ul className="divide-y divide-border rounded-card border border-border bg-card">
            {detail.destinations.map((d) => (
              <li key={d.id} className="space-y-2 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-small font-semibold">{PLACE_COPY[d.kind].place}</span>
                  <PostDestinationBadge destination={d} />
                </div>
                {(() => {
                  const line = destinationLine(d, {
                    scheduledAt: post.scheduledAt,
                    now,
                    missed: statusMissed(d.state, post.scheduledAt ? new Date(post.scheduledAt) : null, now),
                    priceLine,
                    cancelledBy: detail.cancelledBy,
                    cancelledOn: post.updatedAt,
                  });
                  return line ? <p className="text-small text-muted-foreground">{line}</p> : null;
                })()}
                <PostDestinationActions
                  orgId={scope.orgId}
                  postId={post.id}
                  destination={d}
                  connected={context.connected[d.kind]}
                  postState={post.state}
                  price={price}
                />
              </li>
            ))}
          </ul>
        </section>
        {activity && (
          <CommentActivitySection orgId={scope.orgId} postId={post.id} activity={activity} productNames={detail.products.map((p) => p.name)} />
        )}
      </div>
    </div>
  );
}
