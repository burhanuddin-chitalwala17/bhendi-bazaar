import { NextResponse } from "next/server";

import { unsubscribeService } from "@server/notifications/unsubscribe.service";
import { appUrl } from "@server/shared/app-url";
import { ROUTES } from "@server/shared/routes";
import { toErrorResponse } from "@/lib/api-error-response";

type Params = { params: Promise<{ token: string }> };

/** RFC 8058 one-click: a mail provider posts here; the signed token is the only authority (hub-marketing D3). */
export async function POST(_request: Request, { params }: Params) {
  try {
    const { token } = await params;
    const stopped = await unsubscribeService.stop(token, "one-click");
    return new NextResponse(null, { status: stopped ? 200 : 400 });
  } catch (error) {
    return toErrorResponse(error);
  }
}

/** A client that opens the header's URL instead of posting it gets the page, which records the stop. */
export async function GET(_request: Request, { params }: Params) {
  const { token } = await params;
  return NextResponse.redirect(`${appUrl()}${ROUTES.unsubscribe(token)}`, 303);
}
