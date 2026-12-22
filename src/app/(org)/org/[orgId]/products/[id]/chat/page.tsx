import { ChatScreen } from "@/components/listing/chat/ChatScreen";
import { chatSummary } from "@/components/listing/chat/chat-summary";
import { EmptyState } from "@/components/shared/states/EmptyState";
import { DRAFT_PAGE_COPY } from "@/components/product/console/console-copy";
import { adminProductsDAL } from "@/data-access-layer/admin/products.dal";
import { chatCardInputs, orgChatDAL } from "@/data-access-layer/org/chat.dal";
import { requireOrgMember } from "@/lib/org-auth";
import { NotFoundError } from "@server/shared/domain-error";
import { ROUTES } from "@server/shared/routes";

/** A product's chat (listing-chat D10): its latest messages read on the server, the screen a client leaf. */
export default async function OrgProductChatPage({ params }: { params: Promise<{ orgId: string; id: string }> }) {
  const { orgId, id } = await params;
  const scope = await requireOrgMember(orgId);
  const [chat, product, inputs] = await Promise.all([
    orgChatDAL.open(orgId, id, scope.userId),
    adminProductsDAL.getEditableById(id).catch((error: unknown) => {
      if (error instanceof NotFoundError) return null;
      throw error;
    }),
    chatCardInputs(orgId),
  ]);
  // Another shop's product reads as missing, as the product's own page says it (listing-drafts S6).
  if (!chat || !product || product.org.id !== orgId) {
    return <EmptyState title={DRAFT_PAGE_COPY.gone} description="" action={{ label: DRAFT_PAGE_COPY.goneAction, href: ROUTES.org.products(orgId) }} />;
  }
  return <ChatScreen orgId={orgId} productId={id} team={false} help="products" initial={chat} summary={chatSummary(product)} categories={inputs.categories} orgCode={inputs.orgCode} locations={inputs.locations} />;
}
