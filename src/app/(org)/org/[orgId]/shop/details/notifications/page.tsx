import { OrgRole } from "@prisma/client";
import { PageHeader, PageShell } from "@/components/shared/page-shell";
import { AlertsToBuyersCard } from "@/components/notifications/alerts-to-buyers-card";
import { MorningEmailSwitch } from "@/components/notifications/morning-email-switch";
import { OrderUpdatesCard } from "@/components/notifications/order-updates-card";
import { NOTIFICATIONS_UI_COPY } from "@/components/notifications/notifications-copy";
import { SHOP_DETAILS_COPY } from "@/components/org/shop-details/shop-details-copy";
import { requireOrgMember } from "@/lib/org-auth";
import { orderUpdatesService } from "@server/campaigns/order-updates.service";
import { demandAlertsService } from "@server/notifications/demand-alerts.service";
import { notificationsService } from "@server/notifications/notifications.service";
import { ROUTES } from "@server/shared/routes";

/** Notifications (notifications-core ux journey 4): the member's own switches; for the owner, the shop's order updates (order-updates R1). */
export default async function NotificationSettingsPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const scope = await requireOrgMember(orgId);
  const owner = scope.role === OrgRole.OWNER;
  const [morningEmail, orderUpdates, alerts] = await Promise.all([
    notificationsService.morningEmail(scope.userId, scope.orgId),
    owner ? orderUpdatesService.card(scope.orgId) : null,
    owner ? demandAlertsService.rows(scope.orgId) : null,
  ]);

  return (
    <PageShell width="narrow">
      <PageHeader
        help="details"
        title={NOTIFICATIONS_UI_COPY.settings.title}
        description={NOTIFICATIONS_UI_COPY.settings.help}
        back={{ href: ROUTES.org.shopDetails(scope.orgId), label: SHOP_DETAILS_COPY.title }}
      />
      <div className="space-y-4">
        <MorningEmailSwitch orgId={scope.orgId} initial={morningEmail} />
        {orderUpdates && <OrderUpdatesCard orgId={scope.orgId} initial={orderUpdates} />}
        {alerts && <AlertsToBuyersCard orgId={scope.orgId} initial={alerts} />}
      </div>
    </PageShell>
  );
}
