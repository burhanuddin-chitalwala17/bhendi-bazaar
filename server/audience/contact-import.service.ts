import { z } from "zod";

import { DomainError } from "@server/shared/domain-error";
import { enqueue } from "@server/shared/jobs";
import { prisma } from "@server/shared/prisma";
import { audienceService } from "./audience.service";
import { guessColumns, readImportRows } from "./contact-import";
import { importContactsSpec } from "./contact-import.job";
import { contactImportRepository } from "./contact-import.repository";
import {
  IMPORT_PAGE,
  IMPORT_SAMPLES,
  importRowSchema,
  MAX_IMPORT_ROWS,
  type ColumnMatch,
  type ContactImportDTO,
  type ImportPreviewDTO,
} from "./contact-import.types";
import { contactRepository } from "./contact.repository";
import { stopMarkerRepository } from "./stop-marker.repository";

/** A sheet as the bulk reader hands it over: lower-cased headers and each row's cells by header. */
export interface ImportSheet {
  headers: string[];
  rows: { cells: Record<string, string> }[];
}

export const TOO_MANY_ROWS = "Add up to 5,000 rows at a time.";
export const NO_PHONE_COLUMN = "We couldn't find phone numbers. Pick the column that has them.";

function columnsFor(sheet: ImportSheet, chosen: ColumnMatch | null): ColumnMatch | null {
  const columns = chosen ?? guessColumns(sheet.headers);
  if (!columns) return null;
  const known = (h: string | null) => h === null || sheet.headers.includes(h);
  return known(columns.phone) && known(columns.name) && known(columns.email) ? columns : null;
}

/** Contacts from a file (audience R4, D3, Q15): they arrive Not yet, and an upload never revives a STOP. */
export const contactImportService = {
  /** Counts and five masked rows, before anything is written (ux.md: Add from a file). */
  async preview(orgId: string, sheet: ImportSheet, chosen: ColumnMatch | null): Promise<ImportPreviewDTO> {
    const columns = columnsFor(sheet, chosen);
    const total = sheet.rows.length;
    if (!columns || total > MAX_IMPORT_ROWS) return { headers: sheet.headers, columns, total, valid: 0, skipped: 0, stopped: 0, samples: [] };
    const { rows, skipped } = readImportRows(sheet.rows, columns);
    const phones = rows.map((r) => r.phone);
    const stopped = (await contactRepository.countStoppedAmong(orgId, phones)) + (await audienceService.forgottenAmong(orgId, phones)).size;
    const samples = rows.slice(0, IMPORT_SAMPLES).map((r) => ({ name: r.name, last4: r.phone.slice(-4) }));
    return { headers: sheet.headers, columns, total, valid: rows.length, skipped, stopped, samples };
  },

  /** Add: the valid rows kept on the file's row and added by the job, which the row commits with. */
  async start(orgId: string, filename: string, sheet: ImportSheet, chosen: ColumnMatch | null): Promise<{ id: string; valid: number }> {
    if (sheet.rows.length > MAX_IMPORT_ROWS) throw new DomainError(TOO_MANY_ROWS);
    const columns = columnsFor(sheet, chosen);
    if (!columns) throw new DomainError(NO_PHONE_COLUMN);
    const { rows, skipped } = readImportRows(sheet.rows, columns);
    return prisma.$transaction(async (tx) => {
      const { id } = await contactImportRepository.create(tx, { orgId, filename: filename.slice(0, 200), rows, total: sheet.rows.length, skipped });
      await enqueue(tx, importContactsSpec, { orgId, importId: id });
      return { id, valid: rows.length };
    });
  },

  /**
   * The job (D3): 500 at a time, each person a deletion request removed skipped (consent-core D6). A replay
   * upserts the same contacts again and changes nothing; a finished file is not read again.
   */
  async run(orgId: string, importId: string, now = new Date()): Promise<void> {
    const found = await contactImportRepository.queued(orgId, importId);
    if (!found) return;
    const rows = z.array(importRowSchema).parse(found.rows);
    for (let at = 0; at < rows.length; at += IMPORT_PAGE) {
      const page = rows.slice(at, at + IMPORT_PAGE);
      await prisma.$transaction(async (tx) => {
        // Read under the deletion lock, so a request cannot land between this read and the upserts (Q39).
        await stopMarkerRepository.holdAgainstForget(tx, "shared");
        const forgotten = await audienceService.forgottenAmong(orgId, page.map((r) => r.phone), tx);
        const ids: string[] = [];
        for (const row of page) if (!forgotten.has(row.phone)) ids.push(await contactRepository.fromUpload(orgId, row, tx));
        await contactImportRepository.addMembers(importId, ids, tx);
        // Up to three statements a row, 500 rows: well past Prisma's 5 s default on a remote database.
      }, { timeout: 120_000 });
    }
    await contactImportRepository.finish(orgId, importId, now);
  },

  async forOrg(orgId: string): Promise<ContactImportDTO[]> {
    return contactImportRepository.forOrg(orgId);
  },

};
