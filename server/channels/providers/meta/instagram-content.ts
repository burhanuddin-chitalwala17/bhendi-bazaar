import { z } from "zod";
import { createGraphClient, type GraphClient, type GraphContext } from "./graph-client";
import type { IgAccess } from "./instagram-access";

/**
 * Instagram's content publishing (instagram-publishing D2–D4): containers, their status, the publish,
 * the rolling quota, and the account's recent posts for recognising one already published.
 */

/** A container's `status_code`, in Meta's words; anything else reads as still processing. */
export const IG_CONTAINER_STATUS = {
  FINISHED: "FINISHED",
  IN_PROGRESS: "IN_PROGRESS",
  PUBLISHED: "PUBLISHED",
  ERROR: "ERROR",
  EXPIRED: "EXPIRED",
} as const;
export type IgContainerStatus = (typeof IG_CONTAINER_STATUS)[keyof typeof IG_CONTAINER_STATUS];

const ID = z.object({ id: z.union([z.string(), z.number()]).transform(String) });
const STATUS = z.object({ status_code: z.string().optional() }).passthrough();
const LIMIT = z.object({
  data: z
    .array(
      z.object({
        quota_usage: z.number().int().min(0),
        config: z.object({ quota_total: z.number().int().min(0), quota_duration: z.number().int().positive() }).optional(),
      }),
    )
    .min(1),
});
const MEDIA_LIST = z.object({
  data: z.array(z.object({ id: z.union([z.string(), z.number()]).transform(String), caption: z.string().optional(), timestamp: z.string().optional(), permalink: z.string().optional() })),
});
const PERMALINK = z.object({ permalink: z.string().url().optional() });

export interface IgQuota {
  used: number;
  total: number;
  windowSeconds: number;
}

export interface IgRecentMedia {
  id: string;
  caption: string | null;
  at: Date | null;
  permalink: string | null;
}

function known(raw: string | undefined): IgContainerStatus {
  const values = Object.values(IG_CONTAINER_STATUS) as string[];
  return raw && values.includes(raw) ? (raw as IgContainerStatus) : IG_CONTAINER_STATUS.IN_PROGRESS;
}

const at = (access: IgAccess, edge: string) => `/${encodeURIComponent(access.accountId)}/${edge}`;

export function instagramContent(graph: GraphClient = createGraphClient()) {
  return {
    /** Making a container publishes nothing, so a lost answer is a plain failure, retried (ADR-0090). */
    async createContainer(access: IgAccess, params: Record<string, string>, context: GraphContext): Promise<string> {
      const { data } = await graph.call(
        { host: "facebook", method: "POST", path: at(access, "media"), step: "ig.create-container", token: access.token, form: true, body: params, mayHaveTakenEffect: false, context },
        ID,
      );
      return data.id;
    },

    async containerStatus(access: IgAccess, containerId: string, context: GraphContext): Promise<IgContainerStatus> {
      const { data } = await graph.call(
        { host: "facebook", method: "GET", path: `/${encodeURIComponent(containerId)}`, step: "ig.container-status", token: access.token, query: { fields: "status_code" }, context },
        STATUS,
      );
      return known(data.status_code);
    },

    /** The one call that posts; a lost answer is UNCERTAIN, decided by the container's status (D2). */
    async publish(access: IgAccess, containerId: string, context: GraphContext): Promise<string> {
      const { data } = await graph.call(
        { host: "facebook", method: "POST", path: at(access, "media_publish"), step: "ig.media-publish", token: access.token, form: true, body: { creation_id: containerId }, context },
        ID,
      );
      return data.id;
    },

    async quota(access: IgAccess, context: GraphContext): Promise<IgQuota> {
      const { data } = await graph.call(
        { host: "facebook", method: "GET", path: at(access, "content_publishing_limit"), step: "ig.publishing-limit", token: access.token, query: { fields: "quota_usage,config" }, context },
        LIMIT,
      );
      const first = data.data[0];
      return { used: first.quota_usage, total: first.config?.quota_total ?? Number.POSITIVE_INFINITY, windowSeconds: first.config?.quota_duration ?? 86_400 };
    },

    /** The newest feed posts, or live stories, newest first. */
    async recent(access: IgAccess, where: "feed" | "stories", context: GraphContext): Promise<IgRecentMedia[]> {
      const { data } = await graph.call(
        {
          host: "facebook",
          method: "GET",
          path: at(access, where === "feed" ? "media" : "stories"),
          step: where === "feed" ? "ig.recent-media" : "ig.recent-stories",
          token: access.token,
          query: { fields: "id,caption,timestamp,permalink", limit: 25 },
          context,
        },
        MEDIA_LIST,
      );
      return data.data.map((m) => {
        const at = m.timestamp ? new Date(m.timestamp) : null;
        return { id: m.id, caption: m.caption ?? null, at: at && !Number.isNaN(at.getTime()) ? at : null, permalink: m.permalink ?? null };
      });
    },

    async permalink(access: IgAccess, mediaId: string, context: GraphContext): Promise<string | null> {
      const { data } = await graph.call(
        { host: "facebook", method: "GET", path: `/${encodeURIComponent(mediaId)}`, step: "ig.media-permalink", token: access.token, query: { fields: "permalink" }, context },
        PERMALINK,
      );
      return data.permalink ?? null;
    },
  };
}

export type InstagramContent = ReturnType<typeof instagramContent>;
