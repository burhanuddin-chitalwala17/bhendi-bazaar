/** POST /api/org/[orgId]/audience/imports/preview - a file's counts and five masked rows; writes nothing (audience R4, A3). */

import { NextResponse } from "next/server";
import { withOrg } from "@/lib/org-auth";
import { readImportUpload } from "@/lib/validation/schemas/audience-import.schema";
import { contactImportService } from "@server/audience/contact-import.service";
import { parseSheet } from "@server/catalog/bulk/sheet";
import { FEATURE } from "@server/subscriptions/feature-access.types";

export const POST = withOrg<{ orgId: string }>(
  async (request, scope) => {
    const { file, columns } = readImportUpload(await request.formData());
    const sheet = await parseSheet(Buffer.from(await file.arrayBuffer()), file.name);
    return NextResponse.json({ preview: await contactImportService.preview(scope.orgId, sheet, columns) });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
