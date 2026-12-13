import Image from "next/image";
import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { formatDate } from "@/lib/format";
import { ROUTES } from "@server/shared/routes";
import type { InboxPlatform, ThreadPostDTO } from "@server/inbox/inbox-view.types";
import { PLATFORM_NAME, THREAD_POST_COPY } from "./inbox-copy";

/**
 * The post on top of a comment thread (inbox-instagram ux "Comment thread"; inbox-core Q29). A post made in the
 * platform's own app has no row of ours and the comment names only its id, so it is named, never linked.
 */
export function ThreadPost({ orgId, platform, post }: { orgId: string; platform: InboxPlatform; post: ThreadPostDTO | null }) {
  const app = PLATFORM_NAME[platform];
  return (
    <section aria-label={THREAD_POST_COPY.label} className="flex items-start gap-3 rounded-card border border-border p-3">
      <span className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-field bg-muted text-muted-foreground">
        {post?.picture ? <Image src={post.picture} alt={THREAD_POST_COPY.picture} fill sizes="56px" className="object-cover" /> : <Icon name="photo" size="md" />}
      </span>
      {post ? (
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="line-clamp-2 text-small">{post.excerpt || THREAD_POST_COPY.noCaption}</p>
          {post.publishedAt && <p className="text-caption text-muted-foreground">{THREAD_POST_COPY.posted(formatDate(post.publishedAt, { day: "numeric", month: "short" }))}</p>}
          <p className="flex flex-wrap gap-x-4 text-small">
            <Link href={ROUTES.org.post(orgId, post.postId)} prefetch={false} className="inline-flex min-h-10 items-center text-primary underline">
              {THREAD_POST_COPY.seePost}
            </Link>
            {post.permalink && (
              <a href={post.permalink} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center text-primary underline">
                {THREAD_POST_COPY.openOn(app)}
              </a>
            )}
          </p>
        </div>
      ) : (
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="text-small font-medium">{THREAD_POST_COPY.notOurs(app)}</p>
          <p className="text-caption text-muted-foreground">{THREAD_POST_COPY.notOursLine(app)}</p>
        </div>
      )}
    </section>
  );
}
