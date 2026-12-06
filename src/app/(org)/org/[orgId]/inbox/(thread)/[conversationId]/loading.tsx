import { Skeleton } from "@/components/ui/skeleton";
import { SkeletonHeader } from "@/components/shared/states/skeletons";

/** Bubble skeletons while a thread reads (ux "Thread · Loading"). */
export default function InboxThreadLoading() {
  return (
    <div className="flex flex-col gap-3">
      <SkeletonHeader description={false} />
      <Skeleton className="h-12 w-2/3 self-start rounded-card" />
      <Skeleton className="h-10 w-1/2 self-end rounded-card" />
      <Skeleton className="h-16 w-3/4 self-start rounded-card" />
      <Skeleton className="h-11 w-full rounded-field" />
    </div>
  );
}
