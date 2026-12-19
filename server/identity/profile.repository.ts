/**
 * Server-side Profile Repository
 *
 * This repository handles all database operations for user profiles.
 * It uses Prisma to interact with the PostgreSQL database.
 */

import { prisma } from "@server/shared/prisma";
import { userAddressRepository } from "@server/identity/address.repository";
import type {
  ServerProfileData,
  UpdateProfileInput,
  DeliveryAddress
} from "@server/identity/profile.types";
import { ConflictError, NotFoundError } from "@server/shared/domain-error";
import { ADMIN_USER_INCLUDE, toAdminUser } from "@server/identity/admin.user.repository";
import type { AdminUser, UpdateUserInput } from "@server/identity/admin.user.types";

export class ProfileRepository {
  /** Display names by account id, for a chat that says who spoke (listing-chat R14); an account with no name is absent. */
  async namesByIds(ids: readonly string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await prisma.user.findMany({ where: { id: { in: [...ids] } }, select: { id: true, name: true } });
    return new Map(rows.flatMap((r) => (r.name ? [[r.id, r.name] as const] : [])));
  }

  /** An account's login email — nothing else. For notifying the account holder. */
  async findEmailById(userId: string): Promise<string | null> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    return user?.email ?? null;
  }

  /**
   * Get user profile by user ID
   * Creates a profile if it doesn't exist
   */
  async getByUserId(userId: string): Promise<ServerProfileData | null> {
    const user = await prisma.user.findUnique({
      relationLoadStrategy: "join",
      where: { id: userId },
      include: { profile: true },
    });

    if (!user) {
      return null;
    }

    // Create profile if it doesn't exist
    const profile =
      user.profile ??
      (await prisma.profile.create({
        data: { userId: user.id },
      }));

    return {
      user: {
        id: user.id,
        name: user.name ?? null,
        email: user.email ?? null,
        mobile: user.mobile ?? null,
        isEmailVerified: user.isEmailVerified,
        emailVerifiedAt: user.emailVerified ?? null,
      },
      profile: {
        id: profile.id,
        userId: profile.userId,
        profilePic: profile.profilePic,
        // The blob is legacy (PR-41); the address book lives in UserAddress rows.
        addresses: await userAddressRepository.listByUserId(user.id),
      },
    };
  }

  /**
   * Update user and profile information
   */
  async update(
    userId: string,
    input: UpdateProfileInput
  ): Promise<ServerProfileData> {
    const { name, email, mobile, profilePic, addresses } = input;

    // Check if email is changing
    let isEmailChanging = false;
    if (email !== undefined) {
      const currentUser = await prisma.user.findUnique({
        where: { id: userId },
        select: { email: true },
      });
      isEmailChanging = email !== currentUser?.email;

      // Additional safeguard: Check if new email is already taken
      if (isEmailChanging && email) {
        const existingUser = await prisma.user.findUnique({
          where: { email },
          select: { id: true },
        });

        if (existingUser && existingUser.id !== userId) {
          throw new ConflictError("This email is already registered to another account");
        }
      }
    }

    // Update User table if user fields are provided
    if (name !== undefined || email !== undefined || mobile !== undefined) {
      await prisma.user.update({
        where: { id: userId },
        data: {
          ...(name !== undefined && { name }),
          ...(email !== undefined && {
            email,
            // If email is changing, mark as unverified
            ...(isEmailChanging && { isEmailVerified: false }),
          }),
          ...(mobile !== undefined && { mobile }),
        },
      });

      // If email changed, send verification email
      if (isEmailChanging && email) {
        try {
          const { emailService } = await import(
            "@server/notifications/email.service"
          );
          // Delete any existing verification tokens
          await prisma.verificationToken.deleteMany({
            where: { identifier: userId },
          });
          // Send new verification email
          await emailService.sendVerificationEmail(userId, email);
          console.log(`✅ Verification email sent to new address: ${email}`);
        } catch (emailError) {
          console.error("Failed to send verification email:", emailError);
          // Don't fail the update if email sending fails
        }
      }
    }

    // Get the user with profile
    const user = await prisma.user.findUnique({
      relationLoadStrategy: "join",
      where: { id: userId },
      include: { profile: true },
    });

    if (!user) {
      throw new NotFoundError("User not found");
    }

    // Update or create profile
    const nextProfile = await prisma.profile.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        profilePic: profilePic ?? null,
      },
      update: {
        ...(profilePic !== undefined && { profilePic }),
      },
    });

    return {
      user: {
        id: user.id,
        name: user.name ?? null,
        email: user.email ?? null,
        mobile: user.mobile ?? null,
        isEmailVerified: user.isEmailVerified,
        emailVerifiedAt: user.emailVerified ?? null,
      },
      profile: {
        id: nextProfile.id,
        userId: nextProfile.userId,
        profilePic: nextProfile.profilePic,
        addresses: await userAddressRepository.listByUserId(user.id),
      },
    };
  }

  /**
   * Delete user profile
   */
  async delete(userId: string): Promise<void> {
    await prisma.profile.delete({
      where: { userId },
    });
  }

  // --- User: sign-in, sign-up and session claims ---

  /** The whole row, for the credentials check. */
  async findByEmail(email: string) {
    return await prisma.user.findUnique({ where: { email } });
  }

  async findIdByEmail(email: string) {
    return await prisma.user.findUnique({ where: { email }, select: { id: true } });
  }

  async findSignInStateByEmail(email: string) {
    return await prisma.user.findUnique({
      where: { email },
      select: { id: true, isBlocked: true, isEmailVerified: true },
    });
  }

  async findSessionClaims(userId: string) {
    return await prisma.user.findUnique({
      where: { id: userId },
      select: { platformRole: true, isEmailVerified: true, passwordHash: true },
    });
  }

  async findIsEmailVerified(userId: string) {
    return await prisma.user.findUnique({
      where: { id: userId },
      select: { isEmailVerified: true },
    });
  }

  async findVerificationStatus(userId: string) {
    return await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, isEmailVerified: true },
    });
  }

  async findAdminStanding(userId: string) {
    return await prisma.user.findUnique({
      where: { id: userId },
      select: { platformRole: true, isBlocked: true, passwordHash: true },
    });
  }

  async findWithProfile(userId: string) {
    return await prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
  }

  async markEmailVerified(userId: string): Promise<void> {
    await prisma.user.update({
      where: { id: userId },
      data: { isEmailVerified: true, emailVerified: new Date() },
    });
  }

  /**
   * Google vouched for an address whose password nobody verified: the password goes with the claim
   * (pre-hijack, GTM B5). Conditional, so a verification click in between is not undone.
   */
  async claimUnverifiedForOAuth(userId: string): Promise<{ passwordCleared: boolean }> {
    const { count } = await prisma.user.updateMany({
      where: { id: userId, isEmailVerified: false },
      data: { isEmailVerified: true, emailVerified: new Date(), passwordHash: null },
    });
    return { passwordCleared: count > 0 };
  }

  async createPasswordAccount(input: {
    name: string | undefined;
    email: string;
    mobile: string | undefined;
    passwordHash: string;
  }) {
    return await prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        mobile: input.mobile,
        passwordHash: input.passwordHash,
        isEmailVerified: false,
        profile: { create: {} },
      },
    });
  }

  /** The caller vouches the address is provider-verified; the row is created verified. */
  async createVerifiedOAuthAccount(input: {
    name: string | null | undefined;
    email: string;
    image: string | null | undefined;
  }) {
    return await prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        emailVerified: new Date(),
        isEmailVerified: true,
        profile: { create: { profilePic: input.image ?? null } },
      },
    });
  }

  // --- User: what the admin console may set ---

  /**
   * Name, platform role and blocked flag, which the console sets through one command.
   * Lives here so `admin.user.repository.ts` stays read-only and the table keeps one writer.
   */
  async updateAdminFields(userId: string, data: UpdateUserInput): Promise<AdminUser> {
    const updated = await prisma.user.update({
      where: { id: userId },
      data,
      include: ADMIN_USER_INCLUDE,
    });
    return toAdminUser(updated);
  }

  // --- User: passwords ---

  async findPasswordHash(userId: string) {
    return await prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });
  }

  async findPasswordResetCandidate(email: string) {
    return await prisma.user.findUnique({
      where: { email },
      select: { id: true, passwordHash: true, name: true, isEmailVerified: true },
    });
  }

  async updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });
  }

  // --- Profile picture ---

  async setProfilePic(userId: string, profilePic: string): Promise<void> {
    await prisma.profile.upsert({
      where: { userId },
      create: { userId, profilePic },
      update: { profilePic },
    });
  }

  async clearProfilePic(userId: string): Promise<void> {
    await prisma.profile.update({
      where: { userId },
      data: { profilePic: null },
    });
  }

  // --- VerificationToken: email verification and password reset share the table ---

  async createVerificationToken(identifier: string, token: string, expires: Date): Promise<void> {
    await prisma.verificationToken.create({
      data: { identifier, token, expires },
    });
  }

  async findVerificationToken(token: string) {
    return await prisma.verificationToken.findUnique({ where: { token } });
  }

  async findTokenWithIdentifierPrefix(token: string, prefix: string) {
    return await prisma.verificationToken.findFirst({
      where: { token, identifier: { startsWith: prefix } },
    });
  }

  /** deleteMany, not delete: concurrent requests may consume the same token. */
  async deleteVerificationToken(token: string): Promise<void> {
    await prisma.verificationToken.deleteMany({ where: { token } });
  }

  async deleteVerificationTokensFor(identifier: string): Promise<void> {
    await prisma.verificationToken.deleteMany({ where: { identifier } });
  }
}

export const profileRepository = new ProfileRepository();
