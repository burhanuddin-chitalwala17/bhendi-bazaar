import { apiRequest } from "@/lib/api-client";
import type {
  EnhancementDto,
  EnhancementUsage,
  RequestStyledInput,
  SocialPicturePresetsDto,
  StyledAspect,
  StyledPurpose,
  StyledQuoteDto,
} from "@server/content/enhancement.types";

/** A post picture's quote adds its purpose and, with Add words, the read-back (social-posts D2). */
export interface StyledQuoteFor {
  purpose: StyledPurpose;
  lettering: number;
}

/** One AI picture's requests (ai-images/improve-with-ai D3, D4): its price, asking for it, and asking after it. */
export const styledShotApiClient = {
  quote(orgId: string, extraReferences: number, aspect: StyledAspect, signal?: AbortSignal, social?: StyledQuoteFor) {
    const query = new URLSearchParams({ references: String(extraReferences), aspect });
    if (social) {
      query.set("purpose", social.purpose);
      query.set("lettering", String(social.lettering));
    }
    return apiRequest<StyledQuoteDto>(`/api/org/${orgId}/enhancements/styled/quote?${query}`, { signal });
  },

  request(orgId: string, input: RequestStyledInput) {
    return apiRequest<{ enhancement: EnhancementDto; usage: EnhancementUsage }>(`/api/org/${orgId}/enhancements/styled`, {
      method: "POST",
      body: input,
    });
  },

  /** Make a picture from the composer: the post's shape, photos to follow and Add words chips (social-posts D1). */
  presets(orgId: string, postId: string) {
    return apiRequest<{ presets: SocialPicturePresetsDto }>(`/api/org/${orgId}/posts/${postId}/picture`);
  },

  get(orgId: string, id: string) {
    return apiRequest<{ enhancement: EnhancementDto }>(`/api/org/${orgId}/enhancements/${id}`);
  },
};
