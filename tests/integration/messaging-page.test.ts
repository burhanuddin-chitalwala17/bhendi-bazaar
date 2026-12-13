/**
 * whatsapp-sending unit 4 against a real schema: the Messaging page's read, and a settings save that
 * carries the version it read (R8, Q21; spec A1, A3).
 */
import "dotenv/config";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { ensureFixtures, isDisposableDb } from "../helpers/test-db";

describe.skipIf(!isDisposableDb)("messaging page (local db)", () => {
  let prisma: typeof import("@server/shared/prisma").prisma;
  let pageService: typeof import("@server/campaigns/messaging-page.service").messagingPageService;
  let settings: typeof import("@server/campaigns/messaging-settings.service").messagingSettingsService;
  let send: typeof import("@server/campaigns/whatsapp-send.service").whatsAppSendService;
  let ConflictError: typeof import("@server/shared/domain-error").ConflictError;
  let shop: string;
  let actor: string;
  const stamp = `mp${Date.now().toString(36)}`;

  const reset = async () => {
    await prisma.whatsAppSend.deleteMany({ where: { orgId: shop } });
    await prisma.messagingSpend.deleteMany({ where: { orgId: shop } });
    await prisma.messagingSettings.deleteMany({ where: { orgId: shop } });
  };

  beforeAll(async () => {
    ({ prisma } = await import("@server/shared/prisma"));
    ({ messagingPageService: pageService } = await import("@server/campaigns/messaging-page.service"));
    ({ messagingSettingsService: settings } = await import("@server/campaigns/messaging-settings.service"));
    ({ whatsAppSendService: send } = await import("@server/campaigns/whatsapp-send.service"));
    ({ ConflictError } = await import("@server/shared/domain-error"));
    ({ orgId: shop, userId: actor } = await ensureFixtures());
  });
  beforeEach(reset);
  afterAll(async () => {
    await reset();
    await prisma.adminLog.deleteMany({ where: { action: { startsWith: "MESSAGING_" }, resourceId: shop } });
  });

  it("shows the limit the shop set, and what was spent against it (spec A1)", async () => {
    const before = await pageService.page(shop);
    expect(before.spendState).toBe("FIRST_USE");
    await settings.setLimit(shop, actor, 100_000, before.settings.version);
    await prisma.messagingSpend.create({ data: { orgId: shop, month: before.spend.month, spentPaise: 21_200, reservedPaise: 0 } });
    const after = await pageService.page(shop);
    expect(after.settings.limitPaise).toBe(100_000);
    expect(after.spend.spentPaise).toBe(21_200);
    expect(after.spendState).toBe("OK");
    expect(after.marketingLeft).toBe(Math.floor(78_800 / 87));
  });

  it("refuses a save from a form that read an older version, and changes nothing (Q21)", async () => {
    const first = await settings.setLimit(shop, actor, 100_000, 0);
    await expect(settings.setLimit(shop, actor, 500_000, 0)).rejects.toBeInstanceOf(ConflictError);
    await settings.setHours(shop, actor, { ...first.hours, SUN: { open: "11:00", close: "17:00" } }, first.version);
    await expect(settings.setAdvanced(shop, actor, { howOftenDay: 2, howOftenWeek: 5, greetingDelaySeconds: 30, botPauseHours: 12, alertsPerProductPerDay: 1 }, first.version)).rejects.toBeInstanceOf(ConflictError);
    const now = await settings.get(shop);
    expect(now.limitPaise).toBe(100_000);
    expect(now.howOftenDay).toBe(1);
    expect(now.hours.SUN).toEqual({ open: "11:00", close: "17:00" });
  });

  it("refuses a version the shop never had, and writes no row (Q21)", async () => {
    await expect(settings.setLimit(shop, actor, 100_000, 7)).rejects.toBeInstanceOf(ConflictError);
    expect(await prisma.messagingSettings.count({ where: { orgId: shop } })).toBe(0);
  });

  it("two first saves at version 0: one wins, the other is told to reload (Q21)", async () => {
    const results = await Promise.allSettled([settings.setLimit(shop, actor, 100_000, 0), settings.setLimit(shop, actor, 200_000, 0)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")?.reason).toBeInstanceOf(ConflictError);
  });

  it("held sends show on the page with their price, and Send held after raising releases them (spec A3)", async () => {
    await settings.setLimit(shop, actor, 10_000);
    const contact = await prisma.contact.create({ data: { orgId: shop, phoneE164: `+9195${String(Date.now()).slice(-8)}`, source: "ORDER" }, select: { id: true } });
    await prisma.whatsAppSend.create({
      data: { orgId: shop, contactId: contact.id, purpose: "MARKETING", sourceRef: `test:${stamp}`, templateName: "bb_offer", language: "EN", values: {}, state: "HELD", reason: "LIMIT", estimatePaise: 0, idempotencyKey: `${stamp}-held` },
    });
    const held = await pageService.page(shop);
    expect(held.spendState).toBe("AT_LIMIT");
    expect(held.spend.heldCount).toBe(1);
    expect(held.heldPaise).toBe(87);
    await settings.setLimit(shop, actor, 100_000, held.settings.version);
    const result = await send.sendHeld(shop, actor);
    expect(result.stillHeld).toBe(0);
    await prisma.whatsAppSend.deleteMany({ where: { contactId: contact.id } });
    await prisma.contact.delete({ where: { id: contact.id } });
  });
});
