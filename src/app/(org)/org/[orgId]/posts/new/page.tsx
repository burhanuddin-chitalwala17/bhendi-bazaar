import { requireOrgMember } from "@/lib/org-auth";
import { PageHeader } from "@/components/shared/page-shell";
import { PlanBanner } from "@/components/subscriptions/plan-banner";
import { PostComposer } from "@/components/social/post-composer";
import { COMPOSER_COPY, POST_DETAIL_COPY } from "@/components/social/social-copy";
import { postsDAL } from "@/data-access-layer/org/posts.dal";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { FEATURE } from "@server/subscriptions/feature-access.types";
import { ROUTES } from "@server/shared/routes";

export const metadata = { title: ORG_PAGE_TITLES.newPost, robots: { index: false, follow: false } };

/** New post (post-composer journey 1): a full page at every width, the preview beside it from desktop (Q23). */
export default async function NewPostPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const scope = await requireOrgMember(orgId);
  const [context, products] = await Promise.all([postsDAL.context(scope.orgId), postsDAL.products(scope.orgId)]);
  return (
    <div className="space-y-6">
      {!scope.features.socialSelling && <PlanBanner feature={FEATURE.SOCIAL_SELLING} />}
      <PageHeader help="posts" title={COMPOSER_COPY.newTitle} back={{ href: ROUTES.org.posts(scope.orgId), label: POST_DETAIL_COPY.back }} />
      <PostComposer
        orgId={scope.orgId}
        initial={null}
        context={context}
        productSearchPath={`/api/org/${scope.orgId}/promotions/products`}
        initialProducts={products.products}
        commentRule={null}
      />
    </div>
  );
}
