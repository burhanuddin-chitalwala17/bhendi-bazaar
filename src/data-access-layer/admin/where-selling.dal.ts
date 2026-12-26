// DATA ACCESS LAYER FOR "WHERE IT'S SELLING" ON THE TEAM'S PRODUCT PAGE (sale-preview P7, Q18). A read model: it writes nothing.

import { platformListingDAL } from "@/data-access-layer/platform-listing.dal";
import { productTeamService } from "@server/catalog/product-team.service";

/** The caller has already checked the platform role; the places are the product's own shop's. Fails alone, like the shop's. */
export const adminWhereSellingDAL = {
  async forProduct(productId: string) {
    try {
      return await platformListingDAL.whereSelling(await productTeamService.shopOf(productId), productId);
    } catch (error) {
      console.error("[Admin product] where it's selling read failed:", error instanceof Error ? error.name : error);
      return { places: null, refusals: {} };
    }
  },
};
