import { normalizePhone } from "@server/shared/phone";
import type { ColumnMatch, ImportRow } from "./contact-import.types";

const PHONE_HEADER = /phone|mobile|whatsapp|number|contact|फ़ोन|फोन|मोबाइल/i;
const NAME_HEADER = /name|नाम/i;
const EMAIL_HEADER = /e-?mail/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The likeliest phone, name and email columns by their headings; null when none looks like a phone (ux.md: Refused). */
export function guessColumns(headers: string[]): ColumnMatch | null {
  const phone = headers.find((h) => PHONE_HEADER.test(h) && !EMAIL_HEADER.test(h));
  if (!phone) return null;
  const name = headers.find((h) => h !== phone && NAME_HEADER.test(h)) ?? null;
  const email = headers.find((h) => h !== phone && EMAIL_HEADER.test(h)) ?? null;
  return { phone, name, email };
}

/**
 * The file's rows as contacts (Q15): a phone that is not a valid number is skipped and counted; the same
 * number twice is one contact, its first name and email kept.
 */
export function readImportRows(rows: { cells: Record<string, string> }[], columns: ColumnMatch): { rows: ImportRow[]; skipped: number } {
  const byPhone = new Map<string, ImportRow>();
  let skipped = 0;
  for (const { cells } of rows) {
    const phone = normalizePhone(cells[columns.phone] ?? "");
    if (!phone) {
      skipped += 1;
      continue;
    }
    const name = (columns.name && cells[columns.name]?.trim().slice(0, 120)) || null;
    const rawEmail = columns.email ? cells[columns.email]?.trim().toLowerCase() : "";
    const email = rawEmail && EMAIL.test(rawEmail) && rawEmail.length <= 254 ? rawEmail : null;
    const seen = byPhone.get(phone);
    if (seen) {
      seen.name ??= name;
      seen.email ??= email;
    } else {
      byPhone.set(phone, { phone, name, email });
    }
  }
  return { rows: [...byPhone.values()], skipped };
}
