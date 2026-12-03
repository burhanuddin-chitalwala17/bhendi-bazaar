import Link from "next/link";

import { Button } from "@/components/ui/button";
import { StorefrontIdentity } from "@/components/storefront/storefront-identity";
import type { Storefront } from "@/data-access-layer/storefront.dal";
import { THEMED_COPY } from "./themed/themed-copy";
import { ROUTES } from "@server/shared/routes";

/**
 * The storefront's masthead: who the shop is, and the way to read about it.
 *
 * No cover image here. The cover used to sit above this and was the first thing a
 * shared link showed, which spent the top of a phone screen on a picture rather than
 * on what the shop is running right now. The promotions took that slot; the cover
 * moved to the about page, where a visitor has already chosen to read about the shop
 * and a large picture is what they came for (decided 2026-09-19).
 */
export function StorefrontHero({ shop, offersHref = null }: { shop: Storefront; /** audience Q10: only while WhatsApp is connected. */ offersHref?: string | null }) {
  return (
    <header className="space-y-4">
      <StorefrontIdentity shop={shop} />

      {/* The about page is what makes a stranger willing to pay, so it is one tap from
          the top of the shop rather than buried under the grid. */}
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <Link href={ROUTES.storeAbout(shop.handle)}>{THEMED_COPY.aboutThisShop}</Link>
        </Button>
        {offersHref && (
          <Button asChild variant="outline" size="sm">
            <a href={offersHref} target="_blank" rel="noopener noreferrer">{THEMED_COPY.getOffersOnWhatsApp}</a>
          </Button>
        )}
      </div>
    </header>
  );
}
