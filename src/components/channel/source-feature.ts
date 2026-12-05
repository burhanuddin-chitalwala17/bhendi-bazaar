import { FEATURE, type Feature } from "@/components/subscriptions/features";
import { SOCIAL_PLATFORM } from "@server/channels/social/types";

/** The plan a listing source's actions need: a WhatsApp catalogue's is Social selling (whatsapp-catalogue-import Q7). */
export const featureForSource = (channel: string): Feature => (channel === SOCIAL_PLATFORM.WHATSAPP ? FEATURE.SOCIAL_SELLING : FEATURE.CHANNELS);
