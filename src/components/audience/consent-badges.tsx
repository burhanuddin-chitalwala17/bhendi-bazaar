import { StatusBadge, type StatusTone } from "@/components/shared/badges/StatusBadge";
import { CONSENT_STATE, type ConsentState } from "@server/audience/consent.types";
import { badgeLabel } from "./audience-copy";

const TONE: Record<ConsentState | "NOT_YET", StatusTone> = {
  [CONSENT_STATE.OPTED_IN]: "success",
  [CONSENT_STATE.STOPPED]: "destructive",
  NOT_YET: "neutral",
};

/** "WhatsApp: Opted in" and "Email: Not yet": always named, never colour alone (consent-core ux.md). */
export function ConsentBadges({ whatsapp, email }: { whatsapp: ConsentState | null; email: ConsentState | null }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      <StatusBadge tone={TONE[whatsapp ?? "NOT_YET"]} dot>{badgeLabel("WHATSAPP", whatsapp)}</StatusBadge>
      <StatusBadge tone={TONE[email ?? "NOT_YET"]} dot>{badgeLabel("EMAIL", email)}</StatusBadge>
    </span>
  );
}
