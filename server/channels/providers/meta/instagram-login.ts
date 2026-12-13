import { z } from "zod";
import { createGraphClient, type GraphClient } from "./graph-client";
import type { IgAccess } from "./instagram-access";
import { instagramConfigId, metaAppId, metaAppSecret } from "./settings";

/**
 * Instagram API with Unified login (connect-instagram D6): Facebook Login for Business's dialog under
 * the Instagram configuration, the code exchanged for the business's system-user token, the accounts
 * shared with us, the account read, and the webhook subscription. Every call goes through the one Graph client.
 */

/** The webhook fields the inbox and automations read, as Unified login offers them (connect-instagram D6). */
export const INSTAGRAM_FIELDS = ["comments", "messages", "messaging_postbacks", "messaging_seen", "message_reactions"] as const;

const TOKEN = z.object({ access_token: z.string().min(10), expires_in: z.number().int().positive().optional() });
const ACCOUNT = z.object({ id: z.union([z.string(), z.number()]).transform(String), username: z.string().min(1).max(64) });
const ASSIGNED = z.object({ data: z.array(ACCOUNT) });
const OK = z.object({ success: z.boolean() }).passthrough();

export interface InstagramGrant {
  accessToken: string;
  /** Null for a token that never expires, the configuration's setting (D6). */
  expiresAt: Date | null;
}

export interface InstagramAccount {
  /** The professional account's id: what webhooks name and every call addresses. */
  accountId: string;
  username: string;
}

export function instagramLogin(graph: GraphClient = createGraphClient()) {
  return {
    /** `prompt=login` keeps "Log in with Instagram" on the dialog for a shop signed in to Facebook (D6). */
    consentUrl(state: string, redirectUri: string): string {
      const url = new URL("https://www.facebook.com/dialog/oauth");
      url.searchParams.set("client_id", metaAppId());
      url.searchParams.set("config_id", instagramConfigId());
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("prompt", "login");
      url.searchParams.set("state", state);
      return url.toString();
    },

    /** A refusal comes back as `error`; Facebook may append `#_=_`, which never reaches the server. */
    readReturn(params: URLSearchParams): { code: string | null; state: string | null; declined: boolean } {
      return { code: params.get("code") || null, state: params.get("state"), declined: params.has("error") };
    },

    async exchange(code: string, redirectUri: string, now = new Date()): Promise<InstagramGrant> {
      const { data } = await graph.call(
        {
          host: "facebook",
          method: "GET",
          path: "/oauth/access_token",
          step: "ig.exchange-code",
          query: { client_id: metaAppId(), client_secret: metaAppSecret(), redirect_uri: redirectUri, code },
          // A code is spent once; a lost answer cannot be asked for again, so it is a plain failure.
          mayHaveTakenEffect: false,
        },
        TOKEN,
      );
      return { accessToken: data.access_token, expiresAt: data.expires_in ? new Date(now.getTime() + data.expires_in * 1000) : null };
    },

    /** The professional accounts the shop shared in the dialog; a personal account is never among them. */
    async assigned(token: string): Promise<InstagramAccount[]> {
      const { data } = await graph.call(
        { host: "facebook", method: "GET", path: "/me/assigned_instagram_accounts", step: "ig.assigned-accounts", token, query: { fields: "id,username" } },
        ASSIGNED,
      );
      return data.data.map((a) => ({ accountId: a.id, username: a.username }));
    },

    async account(access: IgAccess): Promise<InstagramAccount> {
      const { data } = await graph.call(
        { host: "facebook", method: "GET", path: `/${encodeURIComponent(access.accountId)}`, step: "ig.read-account", token: access.token, query: { fields: "id,username" } },
        ACCOUNT,
      );
      return { accountId: data.id, username: data.username };
    },

    /** Idempotent on Meta's side: subscribing again changes nothing. */
    async subscribe(access: IgAccess): Promise<void> {
      await graph.call(
        {
          host: "facebook",
          method: "POST",
          path: `/${encodeURIComponent(access.accountId)}/subscribed_apps`,
          step: "ig.subscribe",
          token: access.token,
          query: { subscribed_fields: INSTAGRAM_FIELDS.join(",") },
          mayHaveTakenEffect: false,
        },
        OK,
      );
    },

    async unsubscribe(access: IgAccess): Promise<void> {
      await graph.call(
        { host: "facebook", method: "DELETE", path: `/${encodeURIComponent(access.accountId)}/subscribed_apps`, step: "ig.unsubscribe", token: access.token, mayHaveTakenEffect: false },
        OK,
      );
    },
  };
}

export type InstagramLogin = ReturnType<typeof instagramLogin>;
