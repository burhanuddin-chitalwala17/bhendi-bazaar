import { SkeletonHeader, SkeletonRows } from "@/components/shared/states/skeletons";

/** The composer's fields as skeletons, then filled (ux.md Composer "Loading"). */
export default function ComposerLoading() {
  return (
    <div className="space-y-4">
      <SkeletonHeader description={false} />
      <SkeletonRows count={5} />
    </div>
  );
}
