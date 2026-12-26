import { prisma } from "@server/shared/prisma";
import { isUniqueViolation } from "@server/shared/constraint";
import { ConflictError } from "@server/shared/domain-error";
import { DRAFT_MESSAGE, type DraftSavedDTO } from "@server/catalog/product-draft.types";
import { asDraftStep } from "@server/catalog/product-draft.shape";

/** The one read a draft create makes before it writes: has this device's own create id made a draft already. */
export class ProductDraftLookupRepository {
    /**
     * The draft a device's own create id already made, or null. The id is the row's primary key, so no column or migration
     * holds it; an id that names another shop's product is refused without saying whose it is.
     */
    async byClientId(orgId: string, clientId: string): Promise<DraftSavedDTO | null> {
        const row = await prisma.product.findUnique({ where: { id: clientId }, select: { orgId: true, version: true, draftStep: true, lastEditedAt: true, createdAt: true } });
        if (!row) return null;
        if (row.orgId !== orgId) throw new ConflictError(DRAFT_MESSAGE.CLIENT_ID_TAKEN);
        return { id: clientId, version: row.version, lastEditedAt: row.lastEditedAt ?? row.createdAt, draftStep: asDraftStep(row.draftStep), putOnSaleAt: null };
    }

    /** A create that lost on the id to its own twin answers with the twin's draft; any other failure stands. */
    async afterRace(orgId: string, clientId: string | undefined, error: unknown): Promise<DraftSavedDTO> {
        const won = clientId && isUniqueViolation(error, "id") ? await this.byClientId(orgId, clientId) : null;
        if (won) return won;
        throw error;
    }
}

export const productDraftLookupRepository = new ProductDraftLookupRepository();
