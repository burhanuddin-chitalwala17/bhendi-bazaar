"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useMutation } from "@/hooks/core/useMutation";
import { ROUTES } from "@server/shared/routes";

import { channelsApiClient } from "./channelsApiClient";
import { ROW } from "./listing-copy";
import { WHATSAPP_SETTLE } from "./settle-copy";

/** The card's Catalogue step's two ways on when the catalogue could not be read (whatsapp-catalogue-import ux Journey 4, R9). */
export function WhatsAppUnreadable({ orgId }: { orgId: string }) {
  const router = useRouter();
  const skip = useMutation(() => channelsApiClient.settleWhatsAppSkip(orgId), {
    showToast: false,
    onSuccess: () => router.refresh(),
    onError: (error) => toast.error(error.message || ROW.failed),
  });

  return (
    <div className="flex flex-wrap gap-2 pl-6">
      <Button asChild variant="outline" className="min-h-10">
        <Link href={ROUTES.org.bulkProducts(orgId)}>{WHATSAPP_SETTLE.useBulkSheet}</Link>
      </Button>
      <Button variant="ghost" className="min-h-10" onClick={() => void skip.mutate().catch(() => undefined)} pending={skip.isLoading}>
        {WHATSAPP_SETTLE.skip}
      </Button>
    </div>
  );
}
