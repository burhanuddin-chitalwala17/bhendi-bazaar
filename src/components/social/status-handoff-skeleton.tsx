import { SkeletonHeader } from "@/components/shared/states/skeletons";
import { Skeleton } from "@/components/ui/skeleton";
import { STATUS_HANDOFF_COPY as C } from "./social-copy";

/** The handoff's Loading state (ux.md): the picture's 9:16 frame while its rendition is made. */
export function StatusHandoffSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label={C.loading}>
      <SkeletonHeader />
      <Skeleton className="mx-auto aspect-9/16 w-full max-w-xs rounded-card" />
      <Skeleton className="h-24 w-full rounded-field" />
    </div>
  );
}
