import type { Metadata } from "next";

import { PageHeader, PageShell } from "@/components/shared/page-shell";
import { PrivacyPolicy } from "@/components/support/privacy-policy";
import { PRIVACY_PAGE_COPY } from "@/components/support/privacy-policy-copy";
import { APP_NAME } from "@/lib/config";
import { appUrl } from "@server/shared/app-url";
import { ROUTES } from "@server/shared/routes";

export const metadata: Metadata = {
  title: PRIVACY_PAGE_COPY.title,
  description: PRIVACY_PAGE_COPY.metaDescription(APP_NAME),
  alternates: { canonical: `${appUrl()}${ROUTES.privacy}` },
};

/** Bumped by hand with any change to what the page promises; Meta's App Review reads it. */
const UPDATED_ON = "6 December 2026";

export default function PrivacyPage() {
  return (
    <PageShell width="narrow">
      <PageHeader title={PRIVACY_PAGE_COPY.title} description={PRIVACY_PAGE_COPY.description} />
      <PrivacyPolicy updatedOn={UPDATED_ON} origin={appUrl()} />
    </PageShell>
  );
}
