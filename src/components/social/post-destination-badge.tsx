import { StatusBadge } from "@/components/shared/badges/StatusBadge";
import type { PostDestinationDTO } from "@server/social/post.types";
import { rowBadge } from "./post-view";

/** One place's state as a chip (ux.md Posts page "Success"; R8). */
export function PostDestinationBadge({ destination }: { destination: PostDestinationDTO }) {
  const { label, tone, dot } = rowBadge(destination);
  return (
    <StatusBadge tone={tone} dot={dot}>
      {label}
    </StatusBadge>
  );
}
