import type { ZodType } from "zod";
import type { PostDestinationKind, PostShape } from "./post.types";

/**
 * The destination plug contract (post-composer D2): the composer knows no platform, and each
 * destination's platform half (instagram-publishing, whatsapp-status-kit) registers one of these
 * where the worker and the web app import it.
 */

/** What a plug publishes: the post as it is now, and this destination's own fields. */
export interface DestinationToPublish {
  id: string;
  postId: string;
  orgId: string;
  kind: PostDestinationKind;
  caption: string;
  mediaIds: string[];
  productIds: string[];
  fields: unknown;
  /** This try, from 1; a plug reusing a container (instagram-publishing D2) reads it. */
  attempt: number;
  /** The container an earlier try made, if any (instagram-publishing D2). */
  container: { id: string; at: Date } | null;
}

/** What a plug may record while it works, kept over its claim so a retry can reuse it. */
export interface PublishProgress {
  /** False when the claim is no longer this run's: a later run holds it, so this one must not publish. */
  saveContainer(containerId: string, at: Date): Promise<boolean>;
}

/**
 * A plug's answer. `waiting`: the platform is not connected at its time (Q13), not a failure and not
 * retried. `ready`: handed to the shop to post by hand (a Status). A `temporary` failure is retried.
 * `text` is shown to the shop, so it is our words, never the platform's.
 */
export type PublishOutcome =
  | { result: "published"; platformId: string; permalink: string | null }
  | { result: "ready" }
  | { result: "waiting" }
  | { result: "failed"; code: string; text: string; temporary: boolean };

export interface PostDestinationPlug {
  kind: PostDestinationKind;
  accepts(shape: PostShape): boolean;
  /** The plug's own fields, checked at schedule; `{}` when it has none. */
  fieldsSchema: ZodType<unknown>;
  /** True when the shop's platform is not connected, so the destination waits instead of queueing. */
  connectionNeeded(orgId: string): Promise<boolean>;
  publish(destination: DestinationToPublish, progress: PublishProgress): Promise<PublishOutcome>;
}

const plugs = new Map<PostDestinationKind, PostDestinationPlug>();

export function registerDestinationPlug(plug: PostDestinationPlug): PostDestinationPlug {
  if (plugs.has(plug.kind)) throw new Error(`Destination plug "${plug.kind}" is registered twice`);
  plugs.set(plug.kind, plug);
  return plug;
}

/** Null until that destination's platform half is built: schedule refuses it, never guesses. */
export function destinationPlug(kind: PostDestinationKind): PostDestinationPlug | null {
  return plugs.get(kind) ?? null;
}

/** Test seam: forget every plug. */
export function resetDestinationPlugs(): void {
  plugs.clear();
}
