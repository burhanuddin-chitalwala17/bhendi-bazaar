import { notFound, redirect } from "next/navigation";

import { requireOrgMember } from "@/lib/org-auth";
import { PageHeader } from "@/components/shared/page-shell";
import { PostComposer } from "@/components/social/post-composer";
import { COMPOSER_COPY, POST_DETAIL_COPY } from "@/components/social/social-copy";
import { postsDAL } from "@/data-access-layer/org/posts.dal";
import { commentRulesDAL } from "@/data-access-layer/org/comment-rules.dal";
import { isEditable } from "@/components/social/post-view";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { POST_STATE } from "@server/social/post.types";
import { NotFoundError } from "@server/shared/domain-error";
import { ROUTES } from "@server/shared/routes";

export const metadata = { title: ORG_PAGE_TITLES.editPost, robots: { index: false, follow: false } };

/** A draft carried on with, a duplicate, or a scheduled post edited (journeys 5, 6, 9; Q16). */
export default async function EditPostPage({ params }: { params: Promise<{ orgId: string; postId: string }> }) {
  const { orgId, postId } = await params;
  const scope = await requireOrgMember(orgId);
  let read, context, products, commentRule;
  try {
    [read, context, products, commentRule] = await Promise.all([
      postsDAL.detail(scope.orgId, postId),
      postsDAL.context(scope.orgId),
      postsDAL.products(scope.orgId),
      commentRulesDAL.forPost(scope.orgId, postId),
    ]);
  } catch (error) {
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
  const draft = read.detail.post.state === POST_STATE.DRAFT;
  // Cancelled, publishing or done: nothing to edit, so the detail says what it is (R10).
  if (!draft && !isEditable(read.detail.post, read.detail.destinations)) redirect(ROUTES.org.post(scope.orgId, postId));
  return (
    <div className="space-y-6">
      <PageHeader help="posts"
        title={draft ? COMPOSER_COPY.newTitle : COMPOSER_COPY.editTitle}
        back={{ href: draft ? ROUTES.org.posts(scope.orgId) : ROUTES.org.post(scope.orgId, postId), label: POST_DETAIL_COPY.back }}
      />
      {/* Keyed by version, so a re-read after a stale save starts the composer from the newer post (Q15). */}
      <PostComposer
        key={`${read.detail.post.id}:${read.detail.post.version}`}
        orgId={scope.orgId}
        initial={read.detail}
        context={context}
        productSearchPath={`/api/org/${scope.orgId}/promotions/products`}
        initialProducts={products.products}
        commentRule={commentRule}
      />
    </div>
  );
}
