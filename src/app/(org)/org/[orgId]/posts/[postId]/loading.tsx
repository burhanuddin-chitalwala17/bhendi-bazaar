import { SkeletonHeader, SkeletonRows } from "@/components/shared/states/skeletons";

/** The post detail's skeleton while it reads. */
export default function PostLoading() {
  return (
    <div className="space-y-4">
      <SkeletonHeader description={false} />
      <SkeletonRows count={3} />
    </div>
  );
}
