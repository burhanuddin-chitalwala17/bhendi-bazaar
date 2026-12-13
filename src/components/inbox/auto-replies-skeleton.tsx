import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SkeletonRows } from "@/components/shared/states/skeletons";
import { AUTO_REPLIES_COPY as COPY } from "./auto-replies-copy";

/** The Auto-replies tab while it reads (ux: Loading): sections as skeletons, the switch drawn. */
export function AutoRepliesSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="auto-replies-loading" className="text-title">{COPY.title}</Label>
        <Switch id="auto-replies-loading" disabled checked={false} />
      </div>
      <SkeletonRows count={5} thumbnail={false} />
    </div>
  );
}
