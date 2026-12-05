/**
 * social-selling/whatsapp-campaigns unit 2 against a real schema: the run, its stop, a crash resumed, a late one held
 * for the shop (R3, R5, D4, Q3, Q13).
 */
import "dotenv/config";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { ensureFixtures, isDisposableDb } from "../helpers/test-db";
import { approveTemplate } from "../helpers/whatsapp-templates";

describe.skipIf(!isDisposableDb)(
  "whatsapp campaigns: run, stop, resume, late (local db)",
  () => {
    let prisma: typeof import("@server/shared/prisma").prisma;
    let audience: typeof import("@server/audience/audience.service").audienceService;
    let lists: typeof import("@server/audience/contact-list.service").contactListService;
    let campaigns: typeof import("@server/campaigns/campaign.service").campaignService;
    let runner: typeof import("@server/campaigns/campaign-run.service").campaignRunService;
    let sender: typeof import("@server/campaigns/whatsapp-send.service").whatsAppSendService;

    const stamp = `wr${Date.now().toString(36)}`;
    const TEMPLATE = `bb_run_${stamp}`;
    let shop: string;
    let actor: string;
    let templateId: string;
    let n = 0;
    const phone = () =>
      `+9194${String(Date.now()).slice(-6)}${String(++n).padStart(2, "0")}`;

    const contact = async (consent: "in" | "none") => {
      const { id } = await prisma.contact.create({
        data: {
          orgId: shop,
          name: `Buyer ${++n}`,
          phoneE164: phone(),
          source: "ORDER",
        },
        select: { id: true },
      });
      if (consent === "in") {
        await audience.recordOptIn({
          sender: shop,
          contactId: id,
          channel: "WHATSAPP",
          source: "CHAT_KEYWORD",
          evidence: { messageId: `${stamp}-${++n}` },
        });
      }
      return id;
    };

    /** A fresh list of `k` opted-in contacts, so touches from one test never reach another. */
    const listOf = async (k: number) => {
      const ids = await Promise.all(
        Array.from({ length: k }, () => contact("in")),
      );
      return {
        ids,
        listId: (
          await lists.createPicked(shop, `List ${++n}`, { contactIds: ids })
        ).id,
      };
    };

    const confirmed = async (
      k: number,
      at: "now" | "scheduled",
      scheduledAt: Date | null = null,
    ) => {
      const { ids, listId } = await listOf(k);
      const draft = await campaigns.create(shop, actor, {
        name: "New arrivals",
        templateId,
        values: {},
        productIds: [],
        listId,
        scheduledAt,
      });
      const campaign = await campaigns.confirm(shop, draft.id, actor, {
        version: 1,
        count: k,
        at,
      });
      return {
        ids,
        campaign,
        payload: {
          orgId: shop,
          campaignId: campaign.id,
          version: campaign.version,
        },
      };
    };

    const recipients = (campaignId: string) =>
      prisma.campaignRecipient
        .groupBy({
          by: ["state", "reason"],
          where: { campaignId },
          _count: true,
          orderBy: [{ state: "asc" }, { reason: "asc" }],
        })
        .then((rows) =>
          Object.fromEntries(
            rows.map((r) => [
              `${r.state}${r.reason ? `:${r.reason}` : ""}`,
              r._count,
            ]),
          ),
        );
    const sends = (campaignId: string) =>
      prisma.whatsAppSend.findMany({
        where: { orgId: shop, sourceRef: `campaign:${campaignId}` },
        select: {
          contactId: true,
          state: true,
          values: true,
          estimatePaise: true,
        },
      });

    beforeAll(async () => {
      ({ prisma } = await import("@server/shared/prisma"));
      ({ audienceService: audience } =
        await import("@server/audience/audience.service"));
      ({ contactListService: lists } =
        await import("@server/audience/contact-list.service"));
      ({ campaignService: campaigns } =
        await import("@server/campaigns/campaign.service"));
      ({ campaignRunService: runner } =
        await import("@server/campaigns/campaign-run.service"));
      ({ whatsAppSendService: sender } =
        await import("@server/campaigns/whatsapp-send.service"));
      const settings = (
        await import("@server/campaigns/messaging-settings.service")
      ).messagingSettingsService;
      actor = (await ensureFixtures()).userId;
      shop = (
        await prisma.org.create({
          data: {
            code: stamp.toUpperCase(),
            handle: stamp,
            name: "Run Shop",
            email: `${stamp}@example.invalid`,
          },
          select: { id: true },
        })
      ).id;
      await prisma.channelConnection.create({
        data: {
          orgId: shop,
          channel: "whatsapp",
          state: "CONNECTED",
          externalAccountId: `wa-${stamp}`,
          accessToken: "sealed-test",
        },
      });
      await approveTemplate(prisma, shop, TEMPLATE);
      templateId = (
        await prisma.whatsAppTemplate.findFirstOrThrow({
          where: { orgId: shop, name: TEMPLATE },
          select: { id: true },
        })
      ).id;
      await settings.setLimit(shop, actor, null);
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    afterAll(async () => {
      const ids = (
        await prisma.campaign.findMany({
          where: { orgId: shop },
          select: { id: true },
        })
      ).map((c) => c.id);
      const sendIds = (
        await prisma.whatsAppSend.findMany({
          where: { orgId: shop },
          select: { id: true },
        })
      ).map((s) => s.id);
      await prisma.$executeRawUnsafe(
        `DELETE FROM pgboss.job WHERE data->'payload'->>'campaignId' = ANY($1) OR data->'payload'->>'sendId' = ANY($2)`,
        ids,
        sendIds,
      );
      await prisma.channelConnection.deleteMany({ where: { orgId: shop } });
      await prisma.adminLog.deleteMany({ where: { resourceId: shop } });
      await prisma.org.delete({ where: { id: shop } });
    });

    it("sends to everyone confirmed, each by name, and ends DONE (R3, D4)", async () => {
      const { ids, campaign, payload } = await confirmed(3, "now");
      expect(await runner.run(payload)).toBe("done");

      expect(await recipients(campaign.id)).toEqual({ SENT: 3 });
      const rows = await sends(campaign.id);
      expect(rows.map((r) => r.contactId).sort()).toEqual([...ids].sort());
      expect(
        rows.every(
          (r) =>
            r.state === "QUEUED" &&
            /^Buyer \d+$/.test(
              (r.values as { customer_name: string }).customer_name,
            ),
        ),
      ).toBe(true);
      expect((await campaigns.get(shop, campaign.id)).state).toBe("DONE");
    });

    it("recounts at its minute and never sends to more than confirmed (spec A2, Q3)", async () => {
      const at = new Date(Date.now() + 3_600_000);
      const { ids, campaign, payload } = await confirmed(4, "scheduled", at);
      // Since review: one stopped (skipped then), and two joined the list. Five qualify now; four were confirmed.
      await audience.recordStop({
        sender: shop,
        contactId: ids[0],
        channel: "WHATSAPP",
        source: "CHAT_KEYWORD",
        evidence: { messageId: `${stamp}-stop` },
      });
      for (const extra of [await contact("in"), await contact("in")]) {
        await prisma.campaignRecipient.create({
          data: { campaignId: campaign.id, contactId: extra },
        });
      }

      expect(await runner.run(payload, new Date(at.getTime() + 60_000))).toBe(
        "done",
      );
      expect(await recipients(campaign.id)).toEqual({
        SENT: 4,
        "SKIPPED:STOPPED": 1,
        "NOT_SENT:CONFIRMED_REACHED": 1,
      });
      expect(
        await sends(campaign.id).then(
          (r) => r.filter((s) => s.state === "QUEUED").length,
        ),
      ).toBe(4);
      expect(await campaigns.get(shop, campaign.id)).toMatchObject({
        state: "DONE",
        startedById: actor,
      });
    });

    it("stopped half-way: the unsent are NOT_SENT, nothing is reserved for them, and it says who stopped it (spec A3, R5)", async () => {
      const { campaign, payload } = await confirmed(45, "now");
      const deliver = sender.deliverByWhatsApp.bind(sender);
      let calls = 0;
      vi.spyOn(sender, "deliverByWhatsApp").mockImplementation(
        async (input) => {
          const answer = await deliver(input);
          if (++calls === 2) await campaigns.stop(shop, campaign.id, actor);
          return answer;
        },
      );

      // The batch of 20 claimed before the stop goes; the 25 after it do not.
      expect(await runner.run(payload)).toBe("stopped");
      expect(await recipients(campaign.id)).toEqual({
        SENT: 20,
        "NOT_SENT:STOPPED": 25,
      });
      const rows = await sends(campaign.id);
      expect(rows.length).toBe(20);
      expect(rows.reduce((sum, r) => sum + r.estimatePaise, 0)).toBe(20 * 87);
      expect(await campaigns.get(shop, campaign.id)).toMatchObject({
        state: "STOPPED",
        stoppedById: actor,
      });
      await expect(campaigns.stop(shop, campaign.id, actor)).rejects.toThrow(
        "isn't sending",
      );
    });

    it("stopped after a crash: a claim that went keeps its send, one that never left is NOT_SENT (D4, A3)", async () => {
      const { campaign, payload } = await confirmed(5, "now");
      const deliver = sender.deliverByWhatsApp.bind(sender);
      let calls = 0;
      vi.spyOn(sender, "deliverByWhatsApp").mockImplementation(
        async (input) => {
          const answer = await deliver(input);
          if (++calls === 3)
            throw new Error("worker died after the send was written");
          return answer;
        },
      );
      await expect(runner.run(payload)).rejects.toThrow("worker died");
      vi.restoreAllMocks();
      await campaigns.stop(shop, campaign.id, actor);

      expect(await runner.run(payload)).toBe("not-sending");
      expect(await recipients(campaign.id)).toEqual({
        SENT: 3,
        "NOT_SENT:STOPPED": 2,
      });
      expect(
        await prisma.campaignRecipient.count({
          where: { campaignId: campaign.id, state: "SENT", sendId: null },
        }),
      ).toBe(0);
      expect((await sends(campaign.id)).length).toBe(3);
    });

    it("a crash mid-run resumes where it stopped without sending anyone twice (D4)", async () => {
      const { campaign, payload } = await confirmed(5, "now");
      const deliver = sender.deliverByWhatsApp.bind(sender);
      let calls = 0;
      vi.spyOn(sender, "deliverByWhatsApp").mockImplementation(
        async (input) => {
          const answer = await deliver(input);
          if (++calls === 3)
            throw new Error("worker died after the send was written");
          return answer;
        },
      );
      await expect(runner.run(payload)).rejects.toThrow("worker died");
      vi.restoreAllMocks();

      expect(await runner.run(payload)).toBe("done");
      expect(await recipients(campaign.id)).toEqual({ SENT: 5 });
      const rows = await sends(campaign.id);
      expect(new Set(rows.map((r) => r.contactId)).size).toBe(5);
      expect(rows.length).toBe(5);
      // The claim the crash left unanswered was answered on resume, with the send its first ask wrote.
      expect(
        await prisma.campaignRecipient.count({
          where: { campaignId: campaign.id, sendId: null },
        }),
      ).toBe(0);
    });

    it("more than six hours late waits for the shop; Send now then sends it (spec R5, Q13, ux.md journey 6)", async () => {
      const at = new Date(Date.now() + 3_600_000);
      const { campaign, payload } = await confirmed(2, "scheduled", at);
      expect(
        await runner.run(
          payload,
          new Date(at.getTime() + 6 * 3_600_000 + 60_000),
        ),
      ).toBe("late");
      expect((await campaigns.get(shop, campaign.id)).state).toBe("LATE");
      expect(await sends(campaign.id)).toEqual([]);

      expect(await campaigns.sendLate(shop, campaign.id, actor)).toMatchObject({
        state: "SENDING",
        startedById: actor,
      });
      expect(await runner.run(payload)).toBe("done");
      expect(await recipients(campaign.id)).toEqual({ SENT: 2 });
    });

    it("a little late still goes when the worker resumes (Q13)", async () => {
      const at = new Date(Date.now() + 3_600_000);
      const { payload } = await confirmed(1, "scheduled", at);
      expect(
        await runner.run(payload, new Date(at.getTime() + 5 * 3_600_000)),
      ).toBe("done");
    });

    it("a cancelled or edited campaign's run sends nothing (R5, Q13)", async () => {
      const at = new Date(Date.now() + 3_600_000);
      const cancelled = await confirmed(2, "scheduled", at);
      expect(
        (await campaigns.cancel(shop, cancelled.campaign.id, actor)).state,
      ).toBe("CANCELLED");
      expect(
        await runner.run(cancelled.payload, new Date(at.getTime() + 60_000)),
      ).toBe("not-sending");
      expect(await recipients(cancelled.campaign.id)).toEqual({
        "NOT_SENT:CANCELLED": 2,
      });

      const edited = await confirmed(2, "scheduled", at);
      await campaigns.edit(shop, edited.campaign.id, edited.campaign.version, {
        name: "Changed",
        templateId,
        values: {},
        productIds: [],
        listId: null,
        scheduledAt: at,
      });
      expect(
        await runner.run(edited.payload, new Date(at.getTime() + 60_000)),
      ).toBe("gone");
      expect(await sends(edited.campaign.id)).toEqual([]);

      const sending = await confirmed(1, "now");
      await expect(
        campaigns.cancel(shop, sending.campaign.id, actor),
      ).rejects.toThrow("Stop it instead");
    });

    it("a send held at the limit keeps its place, so Send held can never take it past confirmed (Q3, Q21)", async () => {
      const settings = (
        await import("@server/campaigns/messaging-settings.service")
      ).messagingSettingsService;
      const { campaign, payload } = await confirmed(3, "now");
      await prisma.campaignRecipient.create({
        data: { campaignId: campaign.id, contactId: await contact("in") },
      });
      const month = new Date(Date.now() + 330 * 60_000)
        .toISOString()
        .slice(0, 7);
      await settings.setLimit(shop, actor, 10_000);
      const spend = await prisma.messagingSpend.findUnique({
        where: { orgId_month: { orgId: shop, month } },
      });
      // Room for one more at 87 paise.
      await prisma.messagingSpend.upsert({
        where: { orgId_month: { orgId: shop, month } },
        create: { orgId: shop, month, spentPaise: 10_000 - 87 },
        update: { spentPaise: 10_000 - 87 - (spend?.reservedPaise ?? 0) },
      });
      try {
        expect(await runner.run(payload)).toBe("done");
        expect(await recipients(campaign.id)).toEqual({
          SENT: 1,
          "SKIPPED:LIMIT": 2,
          "NOT_SENT:CONFIRMED_REACHED": 1,
        });
      } finally {
        await settings.setLimit(shop, actor, null);
      }
    });
  },
);
