/**
 * The top-of-page photos are reachable from the Shop page itself, not only by tapping the preview:
 * the card says what stands in when none are set, and a save closes the sheet and refreshes the page.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const { getSettings, saveSettings, refresh } = vi.hoisted(() => ({
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/components/org/orgStorefrontApiClient", () => ({ orgStorefrontApiClient: { getSettings, saveSettings } }));

import { TopPhotosCard } from "@/components/org/look/top-photos-card";
import { SECTION_COPY, TOP_PHOTOS_COPY } from "@/components/org/look/section-copy";
import type { StorefrontSettingsDto } from "@server/catalog/storefront.types";

const settings: StorefrontSettingsDto = {
  handle: "noor", name: "Noor", heroUrl: null, hiddenSections: [], updatedAt: "2026-12-01T10:00:00.000Z",
  heroLine: null, heroPhotos: [], heroImages: [], collections: [], claims: [], openingHours: null,
  storefrontHiddenSections: [], claimOptions: [], categoryOptions: [],
};

describe("the top-of-page photos card", () => {
  beforeEach(() => {
    getSettings.mockReset();
    saveSettings.mockReset();
    refresh.mockReset();
  });

  it("says how many photos are set", () => {
    render(<TopPhotosCard orgId="org-1" count={2} hasCover={false} />);
    expect(screen.getByText(TOP_PHOTOS_COPY.count(2))).toBeTruthy();
  });

  it("with no photos, names what stands in: the cover if there is one, else the pattern", () => {
    const { unmount } = render(<TopPhotosCard orgId="org-1" count={0} hasCover />);
    expect(screen.getByText(TOP_PHOTOS_COPY.coverStandsIn)).toBeTruthy();
    unmount();
    render(<TopPhotosCard orgId="org-1" count={0} hasCover={false} />);
    expect(screen.getByText(TOP_PHOTOS_COPY.none)).toBeTruthy();
  });

  it("opens the hero sheet, and a save closes it and refreshes the page", async () => {
    getSettings.mockResolvedValue(settings);
    saveSettings.mockResolvedValue(settings);
    render(<TopPhotosCard orgId="org-1" count={0} hasCover={false} />);
    fireEvent.click(screen.getByRole("button", { name: TOP_PHOTOS_COPY.edit }));
    expect(await screen.findByText(SECTION_COPY.heroPhotosHelp)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(SECTION_COPY.heroLine), { target: { value: "Gold since 1952" } });
    fireEvent.click(screen.getByRole("button", { name: SECTION_COPY.save }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(saveSettings).toHaveBeenCalledWith("org-1", expect.objectContaining({ heroLine: "Gold since 1952" }));
    expect(screen.queryByText(SECTION_COPY.heroPhotosHelp)).toBeNull();
  });
});

describe("the section sheet's frame matches the banner sheet", () => {
  it("has a close button and a Cancel that closes it", async () => {
    getSettings.mockResolvedValue(settings);
    render(<TopPhotosCard orgId="org-1" count={0} hasCover={false} />);
    fireEvent.click(screen.getByRole("button", { name: TOP_PHOTOS_COPY.edit }));
    expect(await screen.findByText(SECTION_COPY.heroPhotosHelp)).toBeTruthy();
    expect(screen.getByRole("button", { name: SECTION_COPY.close })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: SECTION_COPY.cancel }));
    await waitFor(() => expect(screen.queryByText(SECTION_COPY.heroPhotosHelp)).toBeNull());
  });
});
