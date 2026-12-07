import { SkeletonHeader, SkeletonRows } from "@/components/shared/states/skeletons";

/** Figures and rows as skeletons while the Audience page reads (ux.md "Loading"). */
export default function CustomersLoading() {
  return (
    <div className="space-y-4">
      <SkeletonHeader />
      <SkeletonRows count={6} thumbnail={false} />
    </div>
  );
}
