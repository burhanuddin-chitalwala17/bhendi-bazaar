/** The shop's history asks the trail for the team's adds of a marketplace as well as its saves (sale-preview Q-reason). */
import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ list: vi.fn(async () => []) }));
vi.mock("@server/shared/audit/audit.service", () => ({ listResourceActions: h.list, recordAdminAction: vi.fn(), recordAdminActions: vi.fn() }));

import { productTeamService } from "@server/catalog/product-team.service";

describe("productTeamService.history", () => {
  it("reads the send entries beside the team's saves", async () => {
    await productTeamService.history("p1", "o1");
    expect(h.list).toHaveBeenCalledWith("Product", "p1", expect.arrayContaining(["PRODUCT_SENT_TO_MARKETPLACE", "PRODUCT_TEAM_UPDATED"]));
  });
});
