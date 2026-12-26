import { productService } from "@server/catalog/product.service";
import { writingService } from "@server/content/writing.service";
import { writingPort } from "@server/content/writing/port";
import { SpendRefused, spendGuard } from "@server/content/writing/spend-guard";
import { CHAT_READ_INTENT, WRITING_PURPOSE, WritingFailure, type ChatReadReply } from "@server/content/writing/writing.types";
import { DomainError, NotFoundError } from "@server/shared/domain-error";
import { prisma } from "@server/shared/prisma";

import { assistRefused } from "../assist-refusal";
import { FROM_SPEND } from "../assist/assist.service";
import { listingQuestionsService } from "../listing-questions.service";
import type { ChatQuestion } from "../listing-questions.types";
import { readKey } from "./chat-origin";
import { chatReadInput } from "./chat-read-input";
import { chatRecordService } from "./chat-record.service";
import { chatRepository } from "./chat.repository";
import { chatService } from "./chat.service";
import { CHAT_AUTHOR, CHAT_MESSAGE, CHAT_MESSAGE_KIND, CHAT_SENTENCE, type ChatLanguage, type ChatReadResult } from "./chat.types";

/**
 * Reading what the shop typed (listing-chat D4): one message and the product's open questions go to the model, and what it
 * made of them comes back to be shown and confirmed. A read applies nothing. It is never a product: it has no `AssistAsk`, counts
 * in money on the shop's own guard, and the device's ask id is the ledger row's key, so a resent ask replays uncharged.
 */

const subjectOf = (productId: string) => `product:${productId}`;

/** The message and the chat's reply to it are written under ids made of the message (its key across retries, else the ask), so a replayed or retried read writes them once. */
const textSetId = (productId: string, askId: string) => `read:${productId}:${askId}`;

function labelled(reply: ChatReadReply, questions: readonly ChatQuestion[], askId: string, replayed: boolean, contactStripped = false): ChatReadResult {
  const question = reply.fact ? questions.find((q) => q.key === reply.fact) : undefined;
  const optionLabel = (key: string) => ("options" in (question ?? {}) ? (question as { options: Array<{ key: string; label: string }> }).options.find((o) => o.key === key)?.label : undefined) ?? key;
  return {
    askId,
    intent: reply.intent,
    language: reply.language as ChatLanguage | null,
    ...(reply.intent === CHAT_READ_INTENT.ANSWER && reply.fact && reply.answers
      ? { fact: { key: reply.fact, label: question?.key === reply.fact && "label" in question ? question.label : reply.fact }, answers: reply.answers.map((key) => ({ key, label: optionLabel(key) })) }
      : {}),
    ...(reply.intent === CHAT_READ_INTENT.FIELD ? { field: reply.field, text: reply.text, features: reply.features } : {}),
    ...(reply.intent === CHAT_READ_INTENT.NUMBERS ? { numbers: (reply.numbers ?? []).map((n) => ({ kind: n.kind, amount: Number(n.amount), unit: n.unit })), perSet: reply.perSet ?? null } : {}),
    replayed,
    ...(contactStripped ? { contactStripped } : {}),
  };
}

export const chatReadService = {
  async read(orgId: string, productId: string, input: { askId: string; text: string; factKey: string | null; messageKey?: string }, actor: { userId: string }, signal: AbortSignal): Promise<ChatReadResult> {
    // The shop's own product only; another shop's reads as missing and nothing is written.
    const summary = (await productService.batchSummaries(orgId, [productId])).get(productId);
    if (!summary) throw new NotFoundError("Product not found");
    const chat = await chatService.ensure(orgId, productId);
    const { questions } = await listingQuestionsService.forChat(orgId, productId, summary.missing);

    // Kept in the chat whatever happens next (Q11): a limit or a failure does not lose what the shop typed.
    await chatRecordService.recordMessage({ productId, authorKind: CHAT_AUTHOR.SHOP, authorId: actor.userId, kind: CHAT_MESSAGE_KIND.SHOP_TEXT, text: input.text, setId: textSetId(productId, input.messageKey ?? input.askId) });

    const seen = await writingService.usableReplyByKey(readKey(productId, input.askId), orgId);
    if (seen) return labelled(seen as ChatReadReply, questions, input.askId, true);

    let reply: ChatReadReply;
    let contactStripped = false;
    try {
      const subjectKey = subjectOf(productId);
      const prepared = await writingPort.prepare({
        purpose: WRITING_PURPOSE.CHAT_READ, orgId, subjectKey, attempt: 1, idempotencyKey: readKey(productId, input.askId),
        input: { notes: input.text, categories: [], chat: chatReadInput(questions, input.factKey, input.text) }, imageAssetIds: [],
      });
      const reserved = await prisma.$transaction((tx) => spendGuard.reserve(tx, prepared));
      ({ reply, contactStripped } = await writingPort.runChatRead(prepared, reserved, signal));
    } catch (error) {
      if (error instanceof SpendRefused) throw assistRefused(FROM_SPEND[error.reason], error.pausedUntil);
      if (error instanceof WritingFailure) throw new DomainError(CHAT_MESSAGE.READ_FAILED, { status: 503 });
      throw error;
    }

    // The chat speaks the language of the latest read message (Q15); an unusable reply says none.
    if (reply.language) await chatRepository.setLanguage(chat.id, reply.language as ChatLanguage);
    if (reply.intent === CHAT_READ_INTENT.OFF_TOPIC) {
      await chatRecordService.recordMessage({ productId, authorKind: CHAT_AUTHOR.CHAT, kind: CHAT_MESSAGE_KIND.CHAT_SENTENCE, sentence: CHAT_SENTENCE.OFF_TOPIC, setId: `${textSetId(productId, input.messageKey ?? input.askId)}:off` });
    }
    return labelled(reply, questions, input.askId, false, contactStripped);
  },
};
