import type { Metadata } from "next";

import { UnsubscribeNotice } from "@/components/notifications/unsubscribe-notice";
import { unsubscribeDAL } from "@/data-access-layer/unsubscribe.dal";
import { NOTIFICATIONS_COPY } from "@server/notifications/notifications-copy";

const COPY = NOTIFICATIONS_COPY.unsubscribe;

export const metadata: Metadata = { title: COPY.title, robots: { index: false, follow: false } };

/** Where Undo lands; it says "again" only when the undo took (hub-marketing ux.md: Undone, Q4). */
export default async function UnsubscribeUndonePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const result = await unsubscribeDAL.undone(token);
  const shop = result?.view ?? null;
  if (!result?.undone || !shop) return <UnsubscribeNotice shop={shop} lines={[COPY.invalid(shop?.shopName ?? null)]} />;
  return <UnsubscribeNotice shop={shop} lines={[COPY.undone(shop.shopName)]} />;
}
