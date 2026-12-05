import { decryptSecret } from "@server/shared/crypto";
import { registerDestinationPlug, type PostDestinationPlug } from "@server/social/destinations";
import { POST_DESTINATION_KIND, POST_SHAPE, type PostShape } from "@server/social/post.types";
import { connectionHealth } from "./connection-health.service";
import { channelConnectionRepository } from "./channel-connection.repository";
import { CONNECTION_ERROR, CONNECTION_STATE } from "./channel-connection.types";
import { socialPlan } from "./channel-plan";
import { connectionLaneRepository, LANE } from "./connection-lane.repository";
import { instagramFieldsSchema, instagramStoryFieldsSchema } from "./instagram/fields";
import { instagramMedia } from "./instagram/media-out";
import { instagramPublisher, type InstagramPublisherDeps } from "./instagram/publisher";
import { instagramContent } from "./providers/meta/instagram-content";
import { SOCIAL_PLATFORM } from "./social/types";

/**
 * Instagram's half of the composer (instagram-publishing D1–D6): the feed and story plugs, registered
 * on import. The worker entry and the schedule route import this file; social imports no platform.
 */

async function liveConnection(orgId: string): Promise<{ id: string; token: string; accountId: string } | null> {
  const row = await channelConnectionRepository.secretsFor(orgId, SOCIAL_PLATFORM.INSTAGRAM);
  if (!row || row.state !== CONNECTION_STATE.CONNECTED || !row.accessToken || !row.externalAccountId) return null;
  return { id: row.id, token: decryptSecret(row.accessToken), accountId: row.externalAccountId };
}

export function instagramPublisherDeps(overrides: Partial<InstagramPublisherDeps> = {}): InstagramPublisherDeps {
  return {
    content: instagramContent(),
    connection: liveConnection,
    // Through the one door every turn to Needs reconnecting takes, so the shop is told once (connect-whatsapp Q29).
    lostAccess: async (id, now) => {
      await connectionHealth.lost(id, CONNECTION_ERROR.REVOKED, now, (db) => channelConnectionRepository.markNeedsReconnect(id, CONNECTION_ERROR.REVOKED, now, db));
    },
    claimLane: (id, holder, seconds) => connectionLaneRepository.claim(id, LANE.PUBLISH, holder, seconds),
    releaseLane: (id, holder) => connectionLaneRepository.release(id, LANE.PUBLISH, holder),
    media: instagramMedia,
    hasPlan: socialPlan.can,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => new Date(),
    ...overrides,
  };
}

const FEED_SHAPES: readonly PostShape[] = [POST_SHAPE.IMAGE, POST_SHAPE.CAROUSEL, POST_SHAPE.REEL];
/** A story is one picture or one video. */
const STORY_SHAPES: readonly PostShape[] = [POST_SHAPE.IMAGE, POST_SHAPE.REEL];

export function instagramPlugs(deps: InstagramPublisherDeps): PostDestinationPlug[] {
  const publisher = instagramPublisher(deps);
  const connectionNeeded = async (orgId: string) => (await deps.connection(orgId)) === null;
  return [
    { kind: POST_DESTINATION_KIND.IG_FEED, accepts: (shape) => FEED_SHAPES.includes(shape), fieldsSchema: instagramFieldsSchema, connectionNeeded, publish: publisher.feed },
    { kind: POST_DESTINATION_KIND.IG_STORY, accepts: (shape) => STORY_SHAPES.includes(shape), fieldsSchema: instagramStoryFieldsSchema, connectionNeeded, publish: publisher.story },
  ];
}

for (const plug of instagramPlugs(instagramPublisherDeps())) registerDestinationPlug(plug);
