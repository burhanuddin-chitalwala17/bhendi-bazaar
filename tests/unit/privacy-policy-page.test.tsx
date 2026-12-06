/**
 * The privacy page Meta's App Review reads (social-selling privacy-policy.md): every section renders, the
 * facts come from config, and no draft placeholder survives onto the live page.
 */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { PrivacyPolicy } from "@/components/support/privacy-policy";
import { PRIVACY_SECTIONS } from "@/components/support/privacy-policy-copy";
import { APP_SUPPORT_EMAIL, LEGAL, SUPPORT_WHATSAPP } from "@/lib/config";
import { ROUTES } from "@server/shared/routes";

describe("the privacy policy page", () => {
  it("renders every section, with the operator, contacts and the deletion check", () => {
    const { container } = render(<PrivacyPolicy updatedOn="6 December 2026" origin="https://bhendi-bazaar.com" />);
    for (const s of PRIVACY_SECTIONS) expect(screen.getByRole("heading", { level: 2, name: s.title })).toBeTruthy();
    const text = container.textContent ?? "";
    expect(text).toContain(LEGAL.operator);
    expect(text).toContain(LEGAL.address);
    expect(text).toContain(SUPPORT_WHATSAPP.display);
    expect(text).toContain(`https://bhendi-bazaar.com${ROUTES.dataDeletion("")}`);
    expect(container.querySelector(`a[href="mailto:${APP_SUPPORT_EMAIL}"]`)).toBeTruthy();
    expect(container.querySelector(`a[href="mailto:${LEGAL.grievanceOfficer.email}"]`)).toBeTruthy();
  });

  it("shows no draft placeholder or unrendered markup", () => {
    const { container } = render(<PrivacyPolicy updatedOn="6 December 2026" origin="https://bhendi-bazaar.com" />);
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/\[[^\]]*\]|\*|confirm:/i);
  });
});
