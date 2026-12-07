/**
 * Server-side Profile Service
 *
 * This service encapsulates all business logic related to user profiles.
 * It acts as an intermediary between API routes and the repository layer.
 */

import { profileRepository } from "@server/identity/profile.repository";
import type {
  ServerProfileData,
  UpdateProfileInput,
} from "@server/identity/profile.types";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { isValidPhone, normalizePhone, PHONE_MESSAGE } from "@server/shared/phone";

export class ProfileService {
  /**
   * Get profile for a user
   */
  /**
   * The account's login email, for when a delivery address carries none.
   *
   * On the service because `checkout` asks it to address a confirmation
   * ([ADR-0033](../../docs/adr/0033-a-domain-is-reached-through-its-public-surface.md)), and
   * because it is the reason a signed-in buyer gets that email at all — the address book's
   * email is per-address and is not asked for at checkout.
   */
  async findLoginEmail(userId: string): Promise<string | null> {
    return await profileRepository.findEmailById(userId);
  }

  /** The accounts' numbers (E.164) and emails (lower-cased), nothing else (audience Q17). */
  async reachOf(userIds: string[]): Promise<{ phones: string[]; emails: string[] }> {
    const rows = await profileRepository.findReachByIds(userIds);
    const phones = rows.map((r) => (r.mobile ? normalizePhone(r.mobile) : null)).filter((p): p is string => p !== null);
    const emails = rows.map((r) => r.email?.trim().toLowerCase()).filter((e): e is string => !!e);
    return { phones, emails };
  }

  async getProfile(userId: string): Promise<ServerProfileData> {
    const profile = await profileRepository.getByUserId(userId);

    if (!profile) {
      throw new NotFoundError("User not found");
    }

    return profile;
  }

  /**
   * Update user profile with validation
   */
  async updateProfile(
    userId: string,
    input: UpdateProfileInput
  ): Promise<ServerProfileData> {
    // Validate input (includes uniqueness checks)
    await this.validateUpdateInput(userId, input);

    // Update profile
    const updated = await profileRepository.update(userId, input);

    return updated;
  }

  async findUserWithProfile(userId: string) {
    return await profileRepository.findWithProfile(userId);
  }

  async setProfilePic(userId: string, profilePic: string): Promise<void> {
    await profileRepository.setProfilePic(userId, profilePic);
  }

  async clearProfilePic(userId: string): Promise<void> {
    await profileRepository.clearProfilePic(userId);
  }

  /**
   * Delete user profile
   */
  async deleteProfile(userId: string): Promise<void> {
    await profileRepository.delete(userId);
  }

  /**
   * Validate update input
   */
  private async validateUpdateInput(
    userId: string,
    input: UpdateProfileInput
  ): Promise<void> {
    // Validate email format if provided
    if (input.email !== undefined && input.email !== null) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(input.email)) {
        throw new DomainError("Invalid email format");
      }

      // Check if email is already taken by another user
      const existingUser = await profileRepository.findIdByEmail(input.email);

      if (existingUser && existingUser.id !== userId) {
        throw new ConflictError("This email is already registered to another account");
      }
    }

    if (input.mobile !== undefined && input.mobile !== null) {
      if (!isValidPhone(input.mobile)) {
        throw new DomainError(PHONE_MESSAGE);
      }
      // No uniqueness check: a phone may back any number of accounts (ADR-0024).
    }

    // Validate addresses if provided
    if (input.addresses !== undefined && input.addresses !== null) {
      if (!Array.isArray(input.addresses)) {
        throw new DomainError("Addresses must be an array");
      }

      for (const address of input.addresses) {
        if (
          !address.addressLine1 ||
          !address.city ||
          !address.country ||
          !address.pincode 
        ) {
          throw new DomainError("Address is missing required fields");
        }
      }
    }

    // Validate profile picture URL if provided
    if (input.profilePic !== undefined && input.profilePic !== null) {
      try {
        new URL(input.profilePic);
      } catch {
        throw new DomainError("Profile picture must be a valid URL");
      }
    }
  }
}

export const profileService = new ProfileService();
