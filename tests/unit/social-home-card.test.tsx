/**
 * Home's Social selling card (social-home ux.md "State matrix — Home card"; D2): most urgent first, every
 * figure a door, a figure at zero or that failed to answer left out, and the next setup step as the button.
 */
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";

import { SocialHomeCard } from "@/components/social/home-card";
import { SOCIAL_HOME_COPY } from "@/components/social/social-copy";
import { socialHomeView } from "@/components/social/social-home-view";
import { whenWords } from "@/components/social/post-view";
import { ShopPlanProvider } from "@/components/subscriptions/plan-context";
import type { SocialHomeFigures } from "@/data-access-layer/org/social-home.dal";
import { CARD_STATE, type InstagramCardDTO, type WhatsAppCardDTO } from "@server/channels/channel-connection.types";
import { checklist, whatsappChecklist } from "@server/channels/social/checklist";
import { ALL_ON } from "@server/subscriptions/feature-access.types";
import { ROUTES } from "@server/shared/routes";

const ORG = "org-1";
const SIX_PM = "2026-12-04T12:30:00.000Z";

const instagram = (over: Partial<InstagramCardDTO> = {}): InstagramCardDTO => ({
  state: CARD_STATE.CONNECTED,
  label: "Instagram",
  username: "saifee",
  accountKind: null,
  connectedBy: null,
  connectedAt: null,
  disconnectedBy: null,
  disconnectedAt: null,
  lastCheckedAt: null,
  stale: false,
  reason: null,
  messagesOff: false,
  checklist: checklist({ connected: true, repliesAsked: false, messageArrived: true, messagesOff: false, posted: true, commentRuleOn: true }),
  ...over,
});

const whatsapp = (over: Partial<WhatsAppCardDTO> = {}): WhatsAppCardDTO => ({
  state: CARD_STATE.CONNECTED,
  label: "WhatsApp",
  number: null,
  displayName: null,
  quality: null,
  paymentSet: null,
  connectedBy: null,
  connectedAt: null,
  disconnectedBy: null,
  disconnectedAt: null,
  lastCheckedAt: null,
  stale: false,
  reason: null,
  setupFailed: false,
  checklist: whatsappChecklist({ connected: true, limitSet: true, catalogueDone: true, templatesApproved: true, autoRepliesOn: true }),
  settle: { state: "DONE", toSettle: 0 },
  catalogue: null,
  ...over,
});

const figures = (over: Partial<SocialHomeFigures> = {}): SocialHomeFigures => ({
  connections: { instagram: instagram(), whatsapp: whatsapp() },
  inbox: { menu: 0, platforms: [{ platform: "instagram", needsYou: 0, unread: 0 }, { platform: "whatsapp", needsYou: 0, unread: 0 }] },
  answered: 0,
  posts: { published: 0, nextDueAt: null },
  waiting: [],
  spend: { month: "2026-12", spentPaise: 0, reservedPaise: 0, limitPaise: null, heldCount: 0 },
  ...over,
});

const card = (f: SocialHomeFigures) => render(<SocialHomeCard orgId={ORG} locked={false} view={socialHomeView(ORG, f)} />);

describe("the Social selling card on Home", () => {
  it("leads with the messages needing the shop and opens the Inbox on Needs you; the post due follows (spec A1)", () => {
    card(figures({
      inbox: { menu: 2, platforms: [{ platform: "instagram", needsYou: 0, unread: 1 }, { platform: "whatsapp", needsYou: 2, unread: 0 }] },
      posts: { published: 3, nextDueAt: SIX_PM },
    }));
    const links = screen.getAllByRole("link");
    expect(links[0].textContent).toContain(SOCIAL_HOME_COPY.needsYou(2));
    expect(links[0].getAttribute("href")).toBe(ROUTES.org.inbox(ORG, "whatsapp", "needs-you"));
    expect(screen.getByText(SOCIAL_HOME_COPY.posts(3, whenWords(SIX_PM))!)).toBeTruthy();
  });

  it("shows a shop part-way through setup its next step as the card's button, and how far it is (spec A2)", () => {
    card(figures({ connections: { instagram: null, whatsapp: whatsapp({ checklist: whatsappChecklist({ connected: true, limitSet: true, catalogueDone: false, templatesApproved: false, autoRepliesOn: false }) }) } }));
    expect(screen.getByText(SOCIAL_HOME_COPY.steps(2, 5))).toBeTruthy();
    expect(screen.getByText(SOCIAL_HOME_COPY.next("Catalogue", "WhatsApp"))).toBeTruthy();
    expect(screen.getByRole("link", { name: "Catalogue" }).getAttribute("href")).toBe(ROUTES.org.channels(ORG));
    expect(screen.queryByText(SOCIAL_HOME_COPY.allGood)).toBeNull();
  });

  it("puts a connection needing the shop above everything, then messages, then the next step (ux Needs attention, D2)", () => {
    card(figures({
      connections: { instagram: instagram({ state: CARD_STATE.NEEDS_RECONNECT, checklist: null }), whatsapp: whatsapp({ checklist: whatsappChecklist({ connected: true, limitSet: false, catalogueDone: false, templatesApproved: false, autoRepliesOn: false }) }) },
      inbox: { menu: 1, platforms: [{ platform: "instagram", needsYou: 1, unread: 0 }] },
      answered: 34,
    }));
    const text = screen.getByRole("region", { name: SOCIAL_HOME_COPY.title }).textContent ?? "";
    const at = (s: string) => text.indexOf(s);
    expect(at(SOCIAL_HOME_COPY.reconnect.instagram)).toBeGreaterThan(-1);
    expect(at(SOCIAL_HOME_COPY.reconnect.instagram)).toBeLessThan(at(SOCIAL_HOME_COPY.needsYou(1)));
    expect(at(SOCIAL_HOME_COPY.needsYou(1))).toBeLessThan(at(SOCIAL_HOME_COPY.next("Spending limit", "WhatsApp")));
    expect(at(SOCIAL_HOME_COPY.next("Spending limit", "WhatsApp"))).toBeLessThan(at(SOCIAL_HOME_COPY.answered(34)));
    expect(screen.getByRole("link", { name: SOCIAL_HOME_COPY.reconnect.action }).getAttribute("href")).toBe(ROUTES.org.channels(ORG));
  });

  it("leaves out a figure whose owner failed to answer, never showing it as 0 (ux Partial)", () => {
    card(figures({ answered: null, inbox: null, spend: { month: "2026-12", spentPaise: 21_200, reservedPaise: 0, limitPaise: 100_000, heldCount: 0 } }));
    expect(screen.queryByText(/answered automatically/)).toBeNull();
    expect(screen.queryByText(/need you/)).toBeNull();
    expect(screen.getByText(SOCIAL_HOME_COPY.spend("₹212", "₹1,000"))).toBeTruthy();
  });

  it("never says all is good when the inbox or the connections failed to answer (ux Partial)", () => {
    const { unmount } = card(figures({ inbox: null }));
    expect(screen.queryByText(SOCIAL_HOME_COPY.allGood)).toBeNull();
    unmount();
    card(figures({ connections: null }));
    expect(screen.queryByText(SOCIAL_HOME_COPY.allGood)).toBeNull();
  });

  it("gives each platform its own Needs you line, opening the tab that counts it (R2)", () => {
    card(figures({ inbox: { menu: 3, platforms: [{ platform: "instagram", needsYou: 1, unread: 0 }, { platform: "whatsapp", needsYou: 2, unread: 0 }] } }));
    expect(screen.getByRole("link", { name: SOCIAL_HOME_COPY.needsYouOn(1, "Instagram") }).getAttribute("href")).toBe(ROUTES.org.inbox(ORG, "instagram", "needs-you"));
    expect(screen.getByRole("link", { name: SOCIAL_HOME_COPY.needsYouOn(2, "WhatsApp") }).getAttribute("href")).toBe(ROUTES.org.inbox(ORG, "whatsapp", "needs-you"));
  });

  it("leaves out figures at zero, and says all is good when nothing needs the shop (R3, ux All quiet)", () => {
    card(figures({ posts: { published: 2, nextDueAt: null } }));
    const region = within(screen.getByRole("region", { name: SOCIAL_HOME_COPY.title }));
    expect(region.getByText(SOCIAL_HOME_COPY.allGood)).toBeTruthy();
    expect(region.getAllByRole("listitem")).toHaveLength(1);
    expect(region.getByRole("link").getAttribute("href")).toBe(ROUTES.org.posts(ORG, "published"));
  });

  it("offers Connect when nothing is connected (ux First use)", () => {
    card(figures({ connections: { instagram: instagram({ state: CARD_STATE.NOT_CONNECTED, checklist: null }), whatsapp: null } }));
    expect(screen.getByText(SOCIAL_HOME_COPY.firstUse.title)).toBeTruthy();
    expect(screen.getByRole("link", { name: SOCIAL_HOME_COPY.firstUse.action }).getAttribute("href")).toBe(ROUTES.org.channels(ORG));
  });

  it("without the plan shows what social selling does and a locked Connect (ux Refused, R4)", () => {
    render(
      <ShopPlanProvider shop="Saifee" features={{ ...ALL_ON, socialSelling: false }}>
        <SocialHomeCard orgId={ORG} locked view={{ kind: "hidden" }} />
      </ShopPlanProvider>,
    );
    expect(screen.getByText(SOCIAL_HOME_COPY.locked.body)).toBeTruthy();
    expect(screen.getByRole("button", { name: SOCIAL_HOME_COPY.locked.action })).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
