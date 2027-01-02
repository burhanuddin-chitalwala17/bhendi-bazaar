"use client";

import { useRefreshWhile } from "@/hooks/core/useRefreshWhile";

const PAYMENT_WATCH_INTERVAL_MS = 5_000;

/** Re-reads the order while its payment is unconfirmed, so a capture the webhook records shows without a reload. */
export function PaymentWatch({ awaiting }: { awaiting: boolean }) {
  useRefreshWhile(awaiting, PAYMENT_WATCH_INTERVAL_MS);
  return null;
}
