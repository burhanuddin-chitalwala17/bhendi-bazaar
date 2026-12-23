/** A shared phone keeps no one's voice after sign-out (voice-input D3): both sign-out buttons empty the offline stores first. */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const order: string[] = [];
vi.mock("@/lib/offline/clear", () => ({ clearOfflineStores: vi.fn(async () => void order.push("cleared")) }));
vi.mock("next-auth/react", () => ({ signOut: vi.fn(async () => void order.push("signed-out")), useSession: () => ({ data: { user: { name: "Noor", email: "n@x.in" } } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/" }));

const { SignOutButton } = await import("@/components/layout/SignOutButton");
const { ProfileMenu } = await import("@/components/layout/navbar/ProfileMenu");
import { PROFILE_MENU_COPY } from "@/components/layout/navbar/navbar-copy";

describe("sign-out empties the phone's voice store (D3)", () => {
  it("the portal's sign-out button clears before it signs out", async () => {
    order.length = 0;
    render(<SignOutButton />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(order).toEqual(["cleared", "signed-out"]));
  });

  it("the profile menu's sign-out clears before it signs out", async () => {
    order.length = 0;
    render(<ProfileMenu />);
    fireEvent.click(screen.getByRole("button", { name: PROFILE_MENU_COPY.yourAccount }));
    fireEvent.click(await screen.findByText(PROFILE_MENU_COPY.signOut));
    await waitFor(() => expect(order).toEqual(["cleared", "signed-out"]));
  });
});
