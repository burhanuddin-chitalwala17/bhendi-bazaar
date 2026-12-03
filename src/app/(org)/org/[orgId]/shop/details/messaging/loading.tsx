import { Skeleton } from "@/components/ui/skeleton";
import { PageShell } from "@/components/shared/page-shell";

/** ux.md Loading: card skeletons, spend card first. */
export default function Loading() {
  return (
    <PageShell width="narrow">
      <Skeleton className="h-9 w-48" />
      <div className="space-y-4">
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    </PageShell>
  );
}
