import type { Metadata } from "next";

import { UnsubscribeNotice } from "@/components/notifications/unsubscribe-notice";
import { unsubscribeDAL } from "@/data-access-layer/unsubscribe.dal";
import { NOTIFICATIONS_COPY } from "@server/notifications/notifications-copy";

const COPY = NOTIFICATIONS_COPY.unsubscribe;

export const metadata: Metadata = { title: COPY.title, robots: { index: false, follow: false } };

/** Opening the link from a marketing email is the one tap (spec A4); a second visit shows the same. */
export default async function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const shop = await unsubscribeDAL.stop(token);
  if (!shop) return <UnsubscribeNotice shop={null} lines={[COPY.invalid(null)]} />;
  return <UnsubscribeNotice shop={shop} lines={[COPY.stopped(shop.shopName), COPY.stillOrders]} undoToken={token} />;
}
