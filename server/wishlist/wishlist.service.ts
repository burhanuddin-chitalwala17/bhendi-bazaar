import { wishlistRepository } from "@server/wishlist/wishlist.repository";
import type { WishlistProduct } from "@server/wishlist/wishlist.types";
import { NotFoundError } from "@server/shared/domain-error";
import { productService } from "@server/catalog/product.service";
import { profileService } from "@server/identity/profile.service";

/**
 * Wishlist service — saving a product, forgetting one, and reading the set back.
 *
 * There is no guest wishlist and so no sign-in merge: hearting is an authenticated
 * action, and a signed-out visitor is asked to sign in before anything is stored.
 */
export class WishlistService {
  async getWishlist(userId: string): Promise<WishlistProduct[]> {
    return await wishlistRepository.listByUserId(userId);
  }

  async getSavedProductIds(userId: string): Promise<string[]> {
    return await wishlistRepository.listProductIds(userId);
  }

  /**
   * Saves per product, for the org and admin product tables — the wishlist domain's
   * public answer to "how many people want this", so catalog never reads these rows
   * itself.
   */
  async countSavesByProduct(productIds: string[]): Promise<Map<string, number>> {
    return await wishlistRepository.countByProductIds(productIds);
  }

  /**
   * Which products anyone has saved, for the tables' "wishlisted only" filter. Scoped
   * to an org in the portal; unscoped only for the platform's cross-vendor view.
   */
  async listSavedProductIds(orgId?: string): Promise<string[]> {
    return await wishlistRepository.listSavedProductIds(orgId);
  }

  /** The numbers and emails of accounts that saved any of the shop's products (audience "Wishlisted", Q17). */
  async saverKeys(orgId: string): Promise<{ phones: string[]; emails: string[] }> {
    return profileService.reachOf(await wishlistRepository.userIdsSavingFromOrg(orgId));
  }

  /** The accounts that saved any of the shop's products (demand-alerts D4). */
  async saversOf(orgId: string): Promise<string[]> {
    return await wishlistRepository.userIdsSavingFromOrg(orgId);
  }

  /** The numbers and emails of accounts that saved this product (demand-alerts D2). */
  async saverKeysOf(productId: string): Promise<{ phones: string[]; emails: string[] }> {
    return profileService.reachOf(await wishlistRepository.userIdsSaving(productId));
  }

  /**
   * Save a product.
   *
   * The existence check is for the message, not the guarantee — `WishlistItem`'s
   * foreign key is what actually stops a row pointing at nothing, and it still holds
   * if the product is deleted between this read and the insert.
   */
  async addItem(userId: string, productId: string): Promise<void> {
    // Archived products are refused here too (ADR-0029): saving one would promise a
    // buyer something not for sale. Wishes already saved are deliberately left alone —
    // withdrawal is reversible, and a removed wish cannot come back (R5/R6).
    if (!(await productService.isAvailable(productId))) {
      throw new NotFoundError("That product is no longer available");
    }
    await wishlistRepository.add(userId, productId);
  }

  /**
   * Remove a saved product. Reached only from an explicit removal — un-hearting, or
   * Remove on the wishlist page. Carting, buying and stocking out leave a wish alone.
   */
  async removeItem(userId: string, productId: string): Promise<void> {
    await wishlistRepository.remove(userId, productId);
  }
}

export const wishlistService = new WishlistService();
