import { SkeletonHeader, SkeletonRows } from "@/components/shared/states/skeletons";

/** Row skeletons while the Posts page reads (ux.md Posts page "Loading"). */
export default function PostsLoading() {
  return (
    <div className="space-y-4">
      <SkeletonHeader />
      <SkeletonRows count={6} thumbnail />
    </div>
  );
}
