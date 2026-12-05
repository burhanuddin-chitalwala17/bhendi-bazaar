/** POST /api/org/[orgId]/audience/imports - Add: the file's valid rows queued to arrive as Not yet (audience R4, D3, A3). */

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
    return NextResponse.json({ import: await contactImportService.start(scope.orgId, file.name, sheet, columns) }, { status: 201 });
  },
  { feature: FEATURE.SOCIAL_SELLING },
);
