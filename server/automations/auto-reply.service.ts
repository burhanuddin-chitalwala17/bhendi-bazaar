import type { Prisma } from "@prisma/client";
import { socialOwners } from "@server/channels/social-owners.service";
import { inboxRead } from "@server/inbox/inbox-read.service";
import { recordAdminActionIn } from "@server/shared/audit/audit.service";
import { ConflictError } from "@server/shared/domain-error";
import { prisma } from "@server/shared/prisma";
import type { FactOf } from "@server/shared/social-events/facts";
import { PermanentFactError } from "@server/shared/social-events/sinks";
import { AUTOMATIONS_COPY } from "./automations-copy";
import { autoReplyPendingRepository } from "./auto-reply-pending.repository";
import { decide, DEFAULT_KEYWORDS } from "./auto-reply-rules";
import { autoReplySettingsRepository, type AutoReplySettingsRow } from "./auto-reply-settings.repository";
import {
  autoReplyParts,
  autoReplySettingsChange,
  QUESTIONS,
  type AutoDecision,
  type AutoReplyParts,
  type AutoReplySettingsDTO,
  type QuestionId,
} from "./auto-replies.types";

/** Automatic replies to DMs (social-selling/enquiry-autoreplies D1, D2): the shop's settings and the inbound-message sink's decision. */

type Inbound = FactOf<"inbound-message">;

const HOUR = 3_600_000;
const RESOURCE = "AutoReplySettings";

/** Stored parts that no longer read (an older shape) fall back to the defaults rather than stop every reply. */
function readParts(json: Prisma.JsonValue | undefined): AutoReplyParts {
  const parsed = autoReplyParts.safeParse(json ?? {});
  return parsed.success ? parsed.data : {};
}

function mergeParts(stored: AutoReplyParts, change: AutoReplyParts): AutoReplyParts {
  return {
    greeting: change.greeting ?? stored.greeting,
    questions: { ...stored.questions, ...change.questions },
  };
}

function toDto(row: AutoReplySettingsRow | null): AutoReplySettingsDTO {
  const parts = readParts(row?.parts);
  return {
    enabled: row?.enabled ?? false,
    greeting: { en: row?.greetingEn ?? AUTOMATIONS_COPY.greetingEn, hi: row?.greetingHi ?? AUTOMATIONS_COPY.greetingHi },
    greetingOn: parts.greeting?.enabled ?? true,
    questions: QUESTIONS.map((id) => {
      const part = parts.questions?.[id];
      return { id, enabled: part?.enabled ?? true, keywords: part?.keywords ?? DEFAULT_KEYWORDS[id], wording: part?.wording ?? null };
    }),
    starterQuestions: (row?.starterQuestions ?? []) as QuestionId[],
    version: row?.version ?? 0,
  };
}

/** What the sink does with a decision. Unit 1 decides; unit 2 sends the greeting, the answer and the handover. */
async function act(orgId: string, conversationId: string, decision: AutoDecision): Promise<void> {
  console.log(`[automations] auto-reply ${decision.kind} ${"reason" in decision ? decision.reason : "question" in decision ? decision.question : ""} org ${orgId} conversation ${conversationId}`);
}

export const autoReplyService = {
  /** The settings page's view: no row is off, every reply pre-filled (Q1). */
  async settings(orgId: string): Promise<AutoReplySettingsDTO> {
    return toDto(await autoReplySettingsRepository.find(orgId));
  },

  /** A versioned save of whitelisted fields, with its audit entry (Invariant 4). A stale version is a conflict. */
  async save(orgId: string, actorId: string, input: unknown): Promise<AutoReplySettingsDTO> {
    const { version, enabled, greetingEn, greetingHi, parts, starterQuestions } = autoReplySettingsChange.parse(input);
    return prisma.$transaction(async (tx) => {
      // A save names only the parts it changed; the rest keep what the shop set (each question replaced whole).
      const merged = parts && mergeParts(readParts((await autoReplySettingsRepository.findIn(tx, orgId))?.parts), parts);
      const fields = { enabled, greetingEn, greetingHi, parts: merged as Prisma.InputJsonObject | undefined, starterQuestions };
      const row = await autoReplySettingsRepository.save(tx, orgId, version, fields);
      if (!row) throw new ConflictError("These settings changed since you opened them");
      await recordAdminActionIn(tx, { adminId: actorId, action: "AUTO_REPLIES_SAVED", resource: RESOURCE, resourceId: orgId, metadata: { enabled: row.enabled, version: row.version } });
      return toDto(row);
    });
  },

  /** What to do with one buyer's message (D2), once the inbox has stored it; null when replies are off or the shop's own account wrote it. */
  async decideFor(orgId: string, selfIds: readonly string[], fact: Inbound, now = new Date()): Promise<{ conversationId: string; decision: AutoDecision } | null> {
    // The shop's own account never gets an answer: no bot answers itself (hazard: a loop).
    if (selfIds.includes(fact.personKey)) return null;
    const settings = toDto(await autoReplySettingsRepository.find(orgId));
    // Off is the default for every shop (Q1): nothing to read, nothing to decide.
    if (!settings.enabled) return null;
    const context = await inboxRead.forAutomaticReply(orgId, fact.platform, fact.messageId, new Date(now.getTime() - HOUR));
    // The inbox's sink runs first (A-D7): a message it did not store will never appear.
    if (!context) throw new PermanentFactError("enquiry-autoreplies: the message is not in the inbox");
    const decision = decide({
      message: { text: fact.text, buttonPayload: fact.buttonPayload },
      conversation: {
        ...context,
        automaticInLastHour: context.automaticSince,
        greetingPending: await autoReplyPendingRepository.isPending(orgId, context.conversationId),
      },
      settings: {
        enabled: settings.enabled,
        greetingOn: settings.greetingOn,
        // Unit 2 narrows this to questions whose source has an answer (D4); nothing is sent before then.
        offered: settings.questions.filter((q) => q.enabled),
      },
      now,
    });
    return { conversationId: context.conversationId, decision };
  },

  /** The `inbound-message` sink (D2): idempotent, since a drain may hand a message again and unit 2's sends carry its key. */
  async messages(facts: ReadonlyArray<Inbound>): Promise<void> {
    const owners = await socialOwners.of([...new Set(facts.map((fact) => fact.connectionId))]);
    for (const fact of facts) {
      // A connection that does not exist is the inbox sink's to report; it ran first.
      const owner = owners.get(fact.connectionId);
      if (!owner) continue;
      const decided = await this.decideFor(owner.orgId, owner.selfIds, fact);
      if (decided) await act(owner.orgId, decided.conversationId, decided.decision);
    }
  },
};
