/**
 * The Products page's way into the bulk page (bulk-publish R1, Q3, Q8): a picker of exactly the channels whose
 * card offers the bulk page, each linking to that channel's bulk page; nothing when there are none.
 */
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

import { BulkEntryMenu } from "@/components/channel/bulk-entry-menu";
import { bulkEntryChannels } from "@/components/channel/bulk-steps";
import { CARD_STATE, type ChannelCardDTO, type WhatsAppCardDTO } from "@server/channels/channel-connection.types";

const card = (channel: string, label: string, state: ChannelCardDTO["state"]) => ({ channel, label, state }) as ChannelCardDTO;
const whatsapp = (state: WhatsAppCardDTO["state"]) => ({ label: "WhatsApp", state }) as WhatsAppCardDTO;

describe("bulkEntryChannels", () => {
  it("lists a connected marketplace and a connected WhatsApp, as their cards offer the bulk page", () => {
    const channels = bulkEntryChannels({
      cards: [
        card("store", "Your store", CARD_STATE.ALWAYS_ON),
        card("amazon", "Amazon", CARD_STATE.CONNECTED),
        card("flipkart", "Flipkart", CARD_STATE.CONNECTED),
        card("meesho", "Meesho", CARD_STATE.NEEDS_RECONNECT),
        card("google_shopping", "Google Shopping", CARD_STATE.FEED_ON),
      ],
      whatsapp: whatsapp(CARD_STATE.CONNECTED),
    });
    expect(channels).toEqual([
      { channel: "amazon", label: "Amazon" },
      { channel: "flipkart", label: "Flipkart" },
      { channel: "whatsapp", label: "WhatsApp" },
    ]);
  });

  it("leaves out a channel not connected, being set up or needing a reconnect", () => {
    expect(bulkEntryChannels({ cards: [card("amazon", "Amazon", CARD_STATE.RENEWAL_DUE)], whatsapp: whatsapp(CARD_STATE.SETTING_UP) })).toEqual([]);
    expect(bulkEntryChannels({ cards: [], whatsapp: whatsapp(CARD_STATE.NEEDS_RECONNECT) })).toEqual([]);
    expect(bulkEntryChannels({ cards: [], whatsapp: null })).toEqual([]);
  });
});

describe("the Products page's Put on a channel", () => {
  it("opens a picker whose every channel links to its bulk page", async () => {
    render(<BulkEntryMenu orgId="o1" channels={[{ channel: "amazon", label: "Amazon" }, { channel: "whatsapp", label: "WhatsApp" }]} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "Put on a channel" }), { key: "ArrowDown" });
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Amazon" }).getAttribute("href")).toBe("/org/o1/channels/amazon/bulk");
    expect(within(menu).getByRole("menuitem", { name: "WhatsApp" }).getAttribute("href")).toBe("/org/o1/channels/whatsapp/bulk");
  });

  it("is not shown when no channel can take the shop's range", () => {
    const { container } = render(<BulkEntryMenu orgId="o1" channels={[]} />);
    expect(container.innerHTML).toBe("");
  });
});
