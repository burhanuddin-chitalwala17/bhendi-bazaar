import { SkeletonHeader, SkeletonRows } from "@/components/shared/states/skeletons";

/** Row skeletons while the inbox reads (ux "Loading"). */
export default function InboxLoading() {
  return (
    <div className="space-y-4">
      <SkeletonHeader description={false} />
      <SkeletonRows count={6} />
    </div>
  );
}
