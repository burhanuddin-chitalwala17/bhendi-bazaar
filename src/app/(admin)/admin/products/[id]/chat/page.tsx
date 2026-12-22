import { notFound } from "next/navigation";
import { ChatScreen } from "@/components/listing/chat/ChatScreen";
import { chatSummary } from "@/components/listing/chat/chat-summary";
import { adminChatDAL, chatCardInputs } from "@/data-access-layer/admin/chat.dal";
import { adminProductsDAL } from "@/data-access-layer/admin/products.dal";
import { requirePlatformAdminId } from "@/lib/admin-auth";
import { NotFoundError } from "@server/shared/domain-error";

/** The team's view of a shop's product chat (listing-chat D10, R14): the same screen, its sets and lines from the team. */
export default async function AdminProductChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const adminId = await requirePlatformAdminId();
  const opened = await adminChatDAL.open(id, adminId);
  if (!opened) notFound();
  const product = await adminProductsDAL.getEditableById(id).catch((error: unknown) => {
    if (error instanceof NotFoundError) return null;
    throw error;
  });
  if (!product) notFound();
  const inputs = await chatCardInputs(opened.orgId);
  return <ChatScreen orgId={opened.orgId} productId={id} team initial={opened.chat} summary={chatSummary(product)} categories={inputs.categories} orgCode={inputs.orgCode} locations={inputs.locations} />;
}
