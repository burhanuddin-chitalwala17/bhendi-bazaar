/** GET /api/org/[orgId]/inbox/messages/[id]/media - a message's file, fetched through its platform on open (inbox-core D2, R8), or the shop's own picture from its library (Q28) */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { inboxRead } from "@server/inbox/inbox-read.service";
import { byteRange, servedAs } from "@server/inbox/inbox-media";
import { NotFoundError } from "@server/shared/domain-error";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const GET = withOrg<{ orgId: string; id: string }>(async (request, scope, params) => {
  const media = await inboxRead.media(scope.orgId, params.id);
  if (!media) throw new NotFoundError("This file can't be opened here");
  // The shop's own picture is public in the library already; the browser fetches it from there.
  if ("location" in media) return NextResponse.redirect(media.location, { status: 302, headers: { "Cache-Control": "private, max-age=300" } });
  const { type, disposition } = servedAs(media.mimeType);
  const headers: Record<string, string> = {
    "Content-Type": type,
    "Content-Disposition": disposition,
    "Content-Security-Policy": "sandbox",
    "X-Content-Type-Options": "nosniff",
    // Private: a chat's file is the shop's alone, so no shared cache may keep it.
    "Cache-Control": "private, max-age=300",
    "Accept-Ranges": "bytes",
  };
  const bytes = new Uint8Array(media.bytes);
  // Safari plays audio only from a server that answers a range (206).
  const range = byteRange(request.headers.get("range"), bytes.length);
  if (range === "unsatisfiable") return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${bytes.length}` } });
  if (range) {
    return new Response(bytes.slice(range.start, range.end + 1), {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${range.start}-${range.end}/${bytes.length}` },
    });
  }
  return new Response(bytes, { headers });
}, { feature: FEATURE.SOCIAL_SELLING });
