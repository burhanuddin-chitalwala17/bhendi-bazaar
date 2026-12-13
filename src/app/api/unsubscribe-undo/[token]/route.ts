import { NextResponse } from "next/server";

import { unsubscribeService } from "@server/notifications/unsubscribe.service";
import { appUrl } from "@server/shared/app-url";
import { ROUTES } from "@server/shared/routes";
import { toErrorResponse } from "@/lib/api-error-response";

/** The unsubscribe page's Undo form; the page it lands on reads whether it took (hub-marketing D3). */
export async function POST(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    await unsubscribeService.undo(token);
    // 303, so the browser follows with a GET and a reload never posts twice.
    return NextResponse.redirect(`${appUrl()}${ROUTES.unsubscribeUndone(token)}`, 303);
  } catch (error) {
    return toErrorResponse(error);
  }
}
