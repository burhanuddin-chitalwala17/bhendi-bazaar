import { requireOrgMember } from "@/lib/org-auth";
import { channelsDAL } from "@/data-access-layer/channels.dal";
import { PageHeader } from "@/components/shared/page-shell";
import { ChannelCardList } from "@/components/channel/channel-card-list";
import { ConnectResultNote, InstagramResultNote, WhatsAppResultNote } from "@/components/channel/connect-result-note";
import { PAGE_INTRO } from "@/components/channel/channel-copy";
import { isConnectResult, isMarketplaceChannel } from "@server/channels/channel-connection.types";
import { SOCIAL_PLATFORM } from "@server/channels/social/types";
import { CHANNEL_LABELS } from "@server/shared/channels";
import { ORG_CHANNELS_PAGE_COPY } from "@/components/org/pages-copy";
import { ORG_PAGE_TITLES } from "@/app/(org)/org/org-pages-copy";
import { PlanBanner } from "@/components/subscriptions/plan-banner";
import { FEATURE } from "@/components/subscriptions/features";

export const metadata = {
  title: ORG_PAGE_TITLES.channels,
  robots: { index: false, follow: false },
};

/** Where the shop sells: what it has connected (channel-connectors spec R8, ux.md). */
export default async function OrgChannelsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string }>;
  searchParams: Promise<{ result?: string; channel?: string }>;
}) {
  const { orgId } = await params;
  const { result, channel } = await searchParams;
  const scope = await requireOrgMember(orgId);
  const { overview, storePath, storeLabel } = await channelsDAL.page(scope.orgId);
  const outcome =
    result && channel && isConnectResult(result) && isMarketplaceChannel(channel) ? { result, channel } : null;

  return (
    <div className="space-y-6">
      <PageHeader help="channels" title={ORG_CHANNELS_PAGE_COPY.title} description={PAGE_INTRO} />
      {!scope.features.channels && <PlanBanner feature={FEATURE.CHANNELS} />}
      {result && channel === SOCIAL_PLATFORM.INSTAGRAM && isConnectResult(result) && (
        <InstagramResultNote orgId={scope.orgId} result={result} />
      )}
      {result && channel === SOCIAL_PLATFORM.WHATSAPP && isConnectResult(result) && (
        <WhatsAppResultNote orgId={scope.orgId} result={result} />
      )}
      {outcome && (
        <ConnectResultNote
          orgId={scope.orgId}
          channel={outcome.channel}
          label={CHANNEL_LABELS[outcome.channel]}
          result={outcome.result}
        />
      )}
      <ChannelCardList orgId={scope.orgId} cards={overview.cards} storePath={storePath} storeLabel={storeLabel} channelsHeld={scope.features.channels} instagram={overview.instagram} whatsapp={overview.whatsapp} />
    </div>
  );
}
