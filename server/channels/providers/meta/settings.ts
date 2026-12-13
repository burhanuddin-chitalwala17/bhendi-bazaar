import { z } from "zod";

/** The Meta app's settings, read only here; each is checked on its own (meta-foundation D1, D12, Q5). */

const APP_ID = z.string().regex(/^\d{5,20}$/);
const SECRET = z.string().min(16);

function env(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

/** One setting, or an error naming it — never its value, which may be a secret. */
function required<T>(name: string, schema: z.ZodType<T>): T {
  const parsed = schema.safeParse(env(name));
  if (!parsed.success) throw new Error(`Meta setting ${name} is missing or malformed`);
  return parsed.data;
}

function optional<T>(name: string, schema: z.ZodType<T>): T | undefined {
  const value = env(name);
  if (value === undefined) return undefined;
  return required(name, schema);
}

/** The Meta app: WhatsApp, catalogues, and Instagram under Unified login (connect-instagram D6). */
export const metaAppId = () => required("META_APP_ID", APP_ID);
/** For reading what Meta sent, where a missing setting must not stop the read. */
export const metaAppIdIfSet = (): string | null => APP_ID.safeParse(env("META_APP_ID")).data ?? null;
export const metaAppSecret = () => required("META_APP_SECRET", SECRET);
export const webhookVerifyToken = () => required("META_WEBHOOK_VERIFY_TOKEN", SECRET);
/** Facebook Login for Business configurations: WhatsApp's Embedded Signup, and Instagram's. */
export const signupConfigId = () => required("META_SIGNUP_CONFIG_ID", APP_ID);
export const instagramConfigId = () => required("META_INSTAGRAM_CONFIG_ID", APP_ID);

export type MetaProduct = "instagram" | "whatsapp";

/**
 * Every secret a Meta signature may be checked against, the current one first (D12).
 * Instagram and WhatsApp both sign with the Meta app's secret since Instagram moved onto it (connect-instagram D6).
 */
export function signingSecrets(): string[] {
  const previous = optional("META_APP_SECRET_PREVIOUS", SECRET);
  return previous ? [metaAppSecret(), previous] : [metaAppSecret()];
}

/** Whether this deployment can act for a product at all. Never throws. */
export function metaConfigured(product: MetaProduct): boolean {
  try {
    webhookVerifyToken();
    metaAppId();
    metaAppSecret();
    if (product === "instagram") instagramConfigId();
    else signupConfigId();
    return true;
  } catch {
    return false;
  }
}
