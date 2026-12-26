"use client";

import { useParams } from "next/navigation";
import { EmptyState } from "@/components/shared/states/EmptyState";
import { DRAFT_PAGE_COPY } from "@/components/product/console/console-copy";
import { ROUTES } from "@server/shared/routes";

/** "This product no longer exists." with a way back; a not-found boundary gets no params, so the leaf reads them. */
export function ProductGone() {
  const params = useParams();
  const orgId = typeof params.orgId === "string" ? params.orgId : "";
  return (
    <EmptyState
      title={DRAFT_PAGE_COPY.gone}
      description=""
      action={{ label: DRAFT_PAGE_COPY.goneAction, href: orgId ? ROUTES.org.products(orgId) : ROUTES.home }}
    />
  );
}
