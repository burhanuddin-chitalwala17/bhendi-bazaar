import { cache } from "react";
import { audienceService } from "@server/audience/audience.service";
import { waMeUrl } from "@/lib/wa-me";

/** Memoised per request: the layout and the page both draw it. */
const hrefFor = cache(async (orgId: string): Promise<string | null> => {
  const button = await audienceService.storeButton(orgId);
  return button ? waMeUrl(button.digits, button.text) : null;
});

/**
 * "Get offers on WhatsApp" (audience D2, Q10, Q40): `wa.me` to the shop's connected number with the opt-in pre-filled,
 * or null while no number is connected or the shop has switched it off. The switch rides on the page's own profile read.
 */
export async function offersOnWhatsAppHref(shop: { id: string; offersButton: boolean }): Promise<string | null> {
  return shop.offersButton ? hrefFor(shop.id) : null;
}
