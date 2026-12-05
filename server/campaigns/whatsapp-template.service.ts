import type { Prisma } from "@prisma/client";

import { socialOwners } from "@server/channels/social-owners.service";
import { whatsAppPort, type MetaTemplate } from "@server/channels/whatsapp-port.service";
import { recordAdminAction } from "@server/shared/audit/audit.service";
import { isUniqueViolation } from "@server/shared/constraint";
import { enqueue } from "@server/shared/jobs";
import { submitStartersSpec } from "@server/shared/jobs/whatsapp-handoff.job";
import { prisma } from "@server/shared/prisma";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { TEMPLATE_STATE, type FactOf, type TemplateState } from "@server/shared/social-events/facts";
import {
  CAMPAIGNS_COPY,
  MESSAGE_CATEGORY,
  TEMPLATE_BLANK,
  TEMPLATE_STATUS,
  type ChatTemplateDTO,
  type MessageCategory,
  type NewTemplateInput,
  type StarterKey,
  type TemplateContent,
  type TemplateDTO,
  type TemplateLanguage,
  type TemplateStatus,
} from "./campaigns.types";
import { estimatePaise } from "./rates";
import {
  blanksOf,
  categoryFromMeta,
  footerFor,
  languageFromMeta,
  MAX_REASON,
  metaDefinition,
  metaNameOf,
  refusalOf,
  hasProducts,
  starterTemplates,
  statusFromMeta,
} from "./templates";
import { whatsAppTemplateRepository, type WhatsAppTemplateRow } from "./whatsapp-template.repository";

/**
 * A shop's WhatsApp templates (whatsapp-sending D5, R5–R7, Q5, Q7): submitted to Meta from their row,
 * kept in step by Meta's status facts and a daily look that also submits any starter still missing.
 * Meta is called outside any transaction; the row's unique (shop, name, language) is the idempotency.
 */

/** A submission whose answer was lost is asked again once no answer came for this long. */
const STUCK_MINUTES = 60;

const STATUS_FOR_FACT: Partial<Record<TemplateState, TemplateStatus>> = {
  [TEMPLATE_STATE.IN_REVIEW]: TEMPLATE_STATUS.IN_REVIEW,
  [TEMPLATE_STATE.APPROVED]: TEMPLATE_STATUS.APPROVED,
  [TEMPLATE_STATE.REJECTED]: TEMPLATE_STATUS.REJECTED,
  [TEMPLATE_STATE.PAUSED]: TEMPLATE_STATUS.PAUSED,
  [TEMPLATE_STATE.DISABLED]: TEMPLATE_STATUS.DISABLED,
};

const key = (name: string, language: string) => `${name}\u0000${language}`;

function dto(row: WhatsAppTemplateRow): TemplateDTO {
  const category = row.category as MessageCategory;
  return {
    id: row.id,
    name: row.name,
    language: row.language as TemplateLanguage,
    category,
    status: row.status as TemplateStatus,
    rejectionReason: row.rejectionReason,
    pricePaise: estimatePaise(category),
    starterKey: row.starterKey as StarterKey | null,
    content: row.content as unknown as TemplateContent,
    archived: row.archivedAt !== null,
  };
}

/** Asks Meta to make the row's template and records the answer; a lost answer stays SUBMITTING for the look. */
async function submit(row: WhatsAppTemplateRow): Promise<void> {
  const answer = await whatsAppPort.createTemplate(
    row.orgId,
    metaDefinition({ name: row.name, language: row.language as TemplateLanguage, category: row.category as MessageCategory, content: row.content as unknown as TemplateContent }),
  );
  if (answer.outcome === "created") {
    await whatsAppTemplateRepository.verdict(row.orgId, row.id, {
      metaId: answer.metaId,
      status: statusFromMeta(answer.status ?? "") ?? TEMPLATE_STATUS.IN_REVIEW,
      ...(categoryFromMeta(answer.category) ? { category: categoryFromMeta(answer.category)! } : {}),
    });
  } else if (answer.outcome === "refused") {
    await whatsAppTemplateRepository.verdict(row.orgId, row.id, { status: TEMPLATE_STATUS.REJECTED, rejectionReason: CAMPAIGNS_COPY.templateRefused });
  }
}

async function removeAtMeta(orgId: string, metaId: string, name: string): Promise<void> {
  await whatsAppPort.deleteTemplate(orgId, metaId, name).catch((error: unknown) => {
    // The daily look deletes it again: an archived row Meta still lists.
    console.error(JSON.stringify({ scope: "campaigns.template-delete", orgId, error: error instanceof Error ? error.name : "error" }));
  });
}

function verdictOf(meta: MetaTemplate) {
  const status = statusFromMeta(meta.status);
  const category = categoryFromMeta(meta.category);
  return {
    metaId: meta.metaId,
    ...(status ? { status, rejectionReason: status === TEMPLATE_STATUS.REJECTED ? (meta.rejectedReason?.slice(0, MAX_REASON) ?? null) : null } : {}),
    ...(category ? { category } : {}),
  };
}

export const whatsAppTemplateService = {
  /** Every template of the shop, archived ones included, with Meta's verdict and the price of a send (R6). */
  async list(orgId: string): Promise<TemplateDTO[]> {
    return (await whatsAppTemplateRepository.list(orgId)).map(dto);
  },

  /** A shop's own template, or its copy of a starter, submitted to Meta (R6, Q5; spec A5). */
  async create(orgId: string, actorId: string, input: NewTemplateInput): Promise<TemplateDTO> {
    const refusal = refusalOf(input);
    if (refusal) throw new DomainError(refusal, { field: "body" });
    const name = metaNameOf(input.title);
    if (!name) throw new DomainError(CAMPAIGNS_COPY.templateBadTitle, { field: "title" });
    const content: TemplateContent = { header: input.header?.trim() || null, body: input.body.trim(), footer: footerFor(input.category, input.language), buttons: input.buttons };
    let row: WhatsAppTemplateRow;
    try {
      row = await whatsAppTemplateRepository.create({
        orgId,
        name,
        language: input.language,
        category: input.category,
        content: content as unknown as Prisma.InputJsonObject,
        starterKey: null,
        createdById: actorId,
      });
    } catch (error) {
      if (isUniqueViolation(error, "name")) throw new ConflictError(CAMPAIGNS_COPY.templateExists, { field: "title" });
      throw error;
    }
    await recordAdminAction({ adminId: actorId, action: "WHATSAPP_TEMPLATE_SUBMITTED", resource: "WhatsAppTemplate", resourceId: row.id, metadata: { orgId, name, language: input.language } });
    await submit(row);
    return dto((await whatsAppTemplateRepository.find(orgId, row.id))!);
  },

  /** Archived here and deleted at Meta (Q7); sends already made keep their name. */
  async archive(orgId: string, actorId: string, id: string, now: Date = new Date()): Promise<void> {
    const row = await whatsAppTemplateRepository.find(orgId, id);
    if (!row) throw new NotFoundError(CAMPAIGNS_COPY.templateNotFound);
    if (!(await whatsAppTemplateRepository.archive(orgId, id, now))) return;
    await recordAdminAction({ adminId: actorId, action: "WHATSAPP_TEMPLATE_ARCHIVED", resource: "WhatsAppTemplate", resourceId: id, metadata: { orgId, name: row.name, language: row.language } });
    if (row.metaId) await removeAtMeta(orgId, row.metaId, row.name);
  },

  /**
   * The handler of `campaigns.submit-starters` and the daily look (Q3, Q7, Q28): Meta's list brought into
   * our rows, a starter Meta holds but we do not adopted, every starter still missing submitted, a lost
   * submission asked again, an archived one Meta still holds deleted. Not connected: nothing.
   */
  async reconcile(orgId: string, now: Date = new Date()): Promise<{ submitted: number; updated: number }> {
    const listed = await whatsAppPort.listTemplates(orgId);
    if (!listed) return { submitted: 0, updated: 0 };
    const meta = listed.templates;
    const rows = new Map((await whatsAppTemplateRepository.list(orgId)).map((r) => [key(r.name, r.language), r]));
    const starters = new Map(starterTemplates().map((s) => [key(s.name, s.language), s]));
    const atMeta = new Set<string>();
    let updated = 0;

    for (const t of meta) {
      const language = languageFromMeta(t.language);
      if (!language) continue;
      const k = key(t.name, language);
      atMeta.add(k);
      const row = rows.get(k);
      if (row?.archivedAt) {
        if (statusFromMeta(t.status)) await removeAtMeta(orgId, t.metaId, t.name);
        continue;
      }
      if (row) {
        await whatsAppTemplateRepository.verdict(orgId, row.id, verdictOf(t));
        updated += 1;
        continue;
      }
      const starter = starters.get(k);
      const status = statusFromMeta(t.status);
      if (!starter || !status) continue;
      const v = verdictOf(t);
      await whatsAppTemplateRepository.adopt({
        orgId,
        name: starter.name,
        language,
        category: v.category ?? starter.category,
        content: starter.content as unknown as Prisma.InputJsonObject,
        starterKey: starter.key,
        metaId: t.metaId,
        status,
        rejectionReason: v.rejectionReason ?? null,
      });
      updated += 1;
    }

    // Only a whole list says what Meta no longer holds; a cut one would resubmit names Meta still has.
    if (!listed.complete) return { submitted: 0, updated };
    for (const row of rows.values()) {
      if (row.archivedAt || !row.metaId || atMeta.has(key(row.name, row.language)) || row.status === TEMPLATE_STATUS.DISABLED) continue;
      // Deleted at Meta (WhatsApp Manager, another account): sending it would only fail there.
      await whatsAppTemplateRepository.verdict(orgId, row.id, { status: TEMPLATE_STATUS.DISABLED });
      updated += 1;
    }

    let submitted = 0;
    for (const [k, starter] of starters) {
      if (rows.has(k) || atMeta.has(k)) continue;
      let row: WhatsAppTemplateRow;
      try {
        row = await whatsAppTemplateRepository.create({
          orgId,
          name: starter.name,
          language: starter.language,
          category: starter.category,
          content: starter.content as unknown as Prisma.InputJsonObject,
          starterKey: starter.key,
          createdById: null,
        });
      } catch (error) {
        if (isUniqueViolation(error, "name")) continue; // a look running beside this one made it
        throw error;
      }
      await submit(row);
      submitted += 1;
    }

    for (const row of await whatsAppTemplateRepository.stuck(orgId, new Date(now.getTime() - STUCK_MINUTES * 60_000))) {
      if (atMeta.has(key(row.name, row.language))) continue;
      if (!(await whatsAppTemplateRepository.reclaim(orgId, row.id, row.submittedAt))) continue;
      await submit(row);
      submitted += 1;
    }
    return { submitted, updated };
  },

  /** Meta's template-status facts, for the shop that holds the connection only (Q7). */
  async statuses(facts: ReadonlyArray<FactOf<"template-status">>): Promise<void> {
    const owners = await socialOwners.of(facts.map((f) => f.connectionId));
    for (const fact of facts) {
      const owner = owners.get(fact.connectionId);
      const status = STATUS_FOR_FACT[fact.status];
      if (!owner || !status) continue;
      const moved = await whatsAppTemplateRepository.verdictByMetaId(owner.orgId, fact.templateId, {
        status,
        rejectionReason: status === TEMPLATE_STATUS.REJECTED ? (fact.reason?.slice(0, MAX_REASON) ?? null) : null,
      });
      // It beat Meta's answer to our create, so no row holds its id yet: look now rather than tomorrow.
      if (moved === 0) await enqueue(prisma, submitStartersSpec, { orgId: owner.orgId, connectionId: fact.connectionId });
    }
  },

  /**
   * The approved, live templates a thread can send (inbox-whatsapp D3, Q13): only those whose every blank
   * a chat can fill (the buyer's name, the shop's), filled, so the picker previews what the buyer will read.
   */
  async forChat(orgId: string, fill: { customerName: string | null; shopName: string }): Promise<ChatTemplateDTO[]> {
    const known: Partial<Record<string, string>> = { [TEMPLATE_BLANK.SHOP_NAME]: fill.shopName };
    if (fill.customerName?.trim()) known[TEMPLATE_BLANK.CUSTOMER_NAME] = fill.customerName.trim();
    return (await this.list(orgId)).flatMap((t) => {
      // A products template needs products a chat cannot name (Q32).
      if (t.archived || t.status !== TEMPLATE_STATUS.APPROVED || hasProducts(t.content)) return [];
      const blanks = blanksOf(t.content.body);
      if (blanks.some((b) => known[b] === undefined)) return [];
      const values = Object.fromEntries(blanks.map((b) => [b.toLowerCase(), known[b]!]));
      const body = t.content.body.replace(/\{\{\s*([A-Za-z_]+)\s*\}\}/g, (_, b: string) => known[b.toUpperCase()] ?? "");
      const preview = [t.content.header, body, t.content.footer].filter(Boolean).join("\n\n");
      return [{ id: t.id, name: t.name, language: t.language, category: t.category, pricePaise: t.pricePaise, preview, values }];
    });
  },

  /**
   * The approved template a send uses (R7, Q14): the buyer's language, else the caller's, else English.
   * Its category, as Meta last said, prices and caps the send.
   */
  async approvedFor(
    orgId: string,
    name: string,
    languages: ReadonlyArray<string | null>,
    db?: Prisma.TransactionClient,
  ): Promise<{ language: TemplateLanguage; category: MessageCategory } | null> {
    const order = [...new Set([...languages.filter((l): l is string => !!l), "EN"])];
    const row = await whatsAppTemplateRepository.approved(orgId, name, order, db);
    return row ? { language: row.language as TemplateLanguage, category: row.category === MESSAGE_CATEGORY.UTILITY ? MESSAGE_CATEGORY.UTILITY : MESSAGE_CATEGORY.MARKETING } : null;
  },
};
