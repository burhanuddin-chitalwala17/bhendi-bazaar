import type { ListingComplaint } from "./listing-complaints";
import type { RefusalIssueDTO } from "./sell-places.types";

/** The slice of an attribute row the mapping reads: the marketplace's name for it and the fact it is. */
export interface AttributeFact {
  theirCategory: string;
  theirAttribute: string;
  fact: string;
}

/**
 * Which fact answers each issue of a marketplace's refusal (sale-preview D6). Only an attribute the marketplace named, found in the
 * channel map for the type the listing was made under, is a fact; a brand, an MRP, a barcode or a field of the listing itself has no
 * fact, so the chat opens the listing screen instead. An attribute of a nested name ("a.b") is matched by its first part, as the listing
 * screen does.
 */
export function refusalIssues(complaint: ListingComplaint, rows: readonly AttributeFact[]): RefusalIssueDTO[] {
  return complaint.issues.map((issue) => {
    if (issue.need || issue.field || !issue.attribute) return { message: issue.message, fact: null };
    const named = issue.attribute;
    const row = rows.find((r) => (!complaint.theirCategory || r.theirCategory === complaint.theirCategory) && r.theirAttribute.split(".")[0] === named);
    return { message: issue.message, fact: row?.fact ?? null };
  });
}
