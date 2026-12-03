import { cache } from "react";
import { audienceService } from "@server/audience/audience.service";
import { waMeUrl } from "@/lib/wa-me";

/**
 * "Get offers on WhatsApp" (audience D2, Q10): `wa.me` to the shop's connected number with the opt-in pre-filled,
 * or null while no number is connected. Memoised per request: the layout and the page both draw it.
 */
export const offersOnWhatsAppHref = cache(async (orgId: string): Promise<string | null> => {
  const button = await audienceService.storeButton(orgId);
  return button ? waMeUrl(button.digits, button.text) : null;
});
