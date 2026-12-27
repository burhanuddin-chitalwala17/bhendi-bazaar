import { Prisma } from "@prisma/client";
import { prisma } from "@server/shared/prisma";

import { CHAT_PAGE_SIZE, type ChatAuthorKind, type ChatLanguage, type ChatMessageKind, type ChatSentence, type ChatSetKind } from "./chat.types";

/** A chat as stored. */
export interface ChatRow {
  id: string;
  productId: string;
  orgId: string;
  language: ChatLanguage;
}

/** What the chat's one undo record holds (listing-chat D1): enough to put the last set back, never shown. */
export interface UndoRow {
  messageId: string;
  previous: unknown;
  stock: unknown;
  version: number;
}

/** A message as stored; the service turns it into a `ChatMessageDTO`. */
export interface MessageRow {
  id: string;
  createdAt: Date;
  authorKind: ChatAuthorKind;
  authorId: string | null;
  kind: ChatMessageKind;
  text: string | null;
  sentence: string | null;
  facts: string[];
  setKind: ChatSetKind | null;
}

export interface NewMessage {
  chatId: string;
  authorKind: ChatAuthorKind;
  authorId: string | null;
  kind: ChatMessageKind;
  text?: string;
  sentence?: ChatSentence;
  facts?: readonly string[];
  setKind?: ChatSetKind;
  setId?: string;
}

const MESSAGE_SELECT = { id: true, createdAt: true, authorKind: true, authorId: true, kind: true, text: true, sentence: true, facts: true, setKind: true } as const;
const CHAT_SELECT = { id: true, productId: true, orgId: true, language: true } as const;

/**
 * The one reader and writer of `ProductChat`, `ChatMessage` and `ChatUndo` (Invariant 5; listing-chat D1). Writes run
 * loud, outside the draft's quiet scope: none of these tables is a draft's own, and no cached read names them.
 */
export const chatRepository = {
  async byProduct(productId: string, orgId?: string): Promise<ChatRow | null> {
    return await prisma.productChat.findFirst({ where: { productId, ...(orgId ? { orgId } : {}) }, select: CHAT_SELECT });
  },

  /**
   * `ON CONFLICT DO NOTHING` on the product: two first opens make one chat (A1). `created` is true for the one that did, so
   * only it writes the opening sentence.
   */
  async ensure(productId: string, orgId: string): Promise<{ chat: ChatRow; created: boolean }> {
    const made = await prisma.productChat.createMany({ data: [{ productId, orgId }], skipDuplicates: true });
    const chat = await prisma.productChat.findUniqueOrThrow({ where: { productId }, select: CHAT_SELECT });
    return { chat, created: made.count === 1 };
  },

  /**
   * One message, and the chat's `lastMessageAt`. A `setId` already stored writes nothing and returns null: a resent set is a
   * replay, never a second line (D3). Two statements, so a failed second leaves a message and a stale time, never the reverse.
   */
  async addMessage(m: NewMessage): Promise<string | null> {
    const [row] = await prisma.chatMessage.createManyAndReturn({
      data: [{
        chatId: m.chatId, authorKind: m.authorKind, authorId: m.authorId, kind: m.kind,
        text: m.text ?? null, sentence: m.sentence ?? null, facts: [...(m.facts ?? [])], setKind: m.setKind ?? null, setId: m.setId ?? null,
      }],
      skipDuplicates: true,
      select: { id: true, createdAt: true },
    });
    if (!row) return null;
    await prisma.productChat.update({ where: { id: m.chatId }, data: { lastMessageAt: row.createdAt } });
    return row.id;
  },

  /** The chat's latest messages, newest first; one more than a page, so the caller knows whether there are earlier ones. */
  async latest(chatId: string): Promise<MessageRow[]> {
    return (await prisma.chatMessage.findMany({
      where: { chatId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: CHAT_PAGE_SIZE + 1, select: MESSAGE_SELECT,
    })) as MessageRow[];
  },

  /**
   * A page beside a message of this chat: before it (newest first) or after it (oldest first). Null when the message is not
   * this chat's, so another chat's id is no way to read it.
   */
  async beside(chatId: string, messageId: string, direction: "before" | "after"): Promise<MessageRow[] | null> {
    const at = await prisma.chatMessage.findFirst({ where: { id: messageId, chatId }, select: { id: true, createdAt: true } });
    if (!at) return null;
    const earlier = direction === "before";
    const op = earlier ? "lt" : "gt";
    return (await prisma.chatMessage.findMany({
      where: { chatId, OR: [{ createdAt: { [op]: at.createdAt } }, { createdAt: at.createdAt, id: { [op]: at.id } }] },
      orderBy: [{ createdAt: earlier ? "desc" : "asc" }, { id: earlier ? "desc" : "asc" }],
      take: CHAT_PAGE_SIZE + 1,
      select: MESSAGE_SELECT,
    })) as MessageRow[];
  },

  /** The message a device-made set id wrote, for the replay of a resent set (D3). */
  async messageBySetId(setId: string): Promise<{ id: string; chatId: string; facts: string[] } | null> {
    return await prisma.chatMessage.findUnique({ where: { setId }, select: { id: true, chatId: true, facts: true } });
  },

  /** The language of the latest read message, which words the chat's own sentences (D1, Q15). */
  async setLanguage(chatId: string, language: ChatLanguage): Promise<void> {
    await prisma.productChat.update({ where: { id: chatId }, data: { language } });
  },

  async undoOf(chatId: string): Promise<UndoRow | null> {
    return await prisma.chatUndo.findUnique({ where: { chatId }, select: { messageId: true, previous: true, stock: true, version: true } });
  },

  /**
   * The last set's record, replacing the one before it: one row per chat (D1, H5). A record of an older version never replaces a
   * newer one, so two sets landing out of order leave Undo on the latest.
   */
  async replaceUndo(chatId: string, u: { messageId: string; previous: object; stock: object | null; version: number }): Promise<void> {
    const previous = JSON.stringify(u.previous);
    const stock = u.stock === null ? null : JSON.stringify(u.stock);
    // One statement, so a second set never trips the primary key and logs an error: it updates the row, and only to a newer version.
    await prisma.$executeRaw`
      INSERT INTO "ChatUndo" ("chatId", "messageId", "previous", "stock", "version")
      VALUES (${chatId}::text, ${u.messageId}::text, ${previous}::jsonb, ${stock}::jsonb, ${u.version}::int)
      ON CONFLICT ("chatId") DO UPDATE SET
        "messageId" = EXCLUDED."messageId", "previous" = EXCLUDED."previous", "stock" = EXCLUDED."stock",
        "version" = EXCLUDED."version", "createdAt" = now()
      WHERE "ChatUndo"."version" < EXCLUDED."version"`;
  },

  /** Takes the undo record if it is still the one for this message: two taps of Undo undo once. */
  async claimUndo(chatId: string, messageId: string): Promise<boolean> {
    return (await prisma.chatUndo.deleteMany({ where: { chatId, messageId } })).count === 1;
  },
};
