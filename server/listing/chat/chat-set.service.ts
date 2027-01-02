import { productsService } from "@server/catalog/admin.product.service";
import { productChangeService } from "@server/catalog/product-change.service";
import { productService } from "@server/catalog/product.service";
import { categoryService } from "@server/catalog/category.service";
import { productTeamService } from "@server/catalog/product-team.service";
import type { ProductChange, ProductChangeBasis } from "@server/catalog/product-change.types";
import { writingService } from "@server/content/writing.service";
import { ConflictError, DomainError, NotFoundError } from "@server/shared/domain-error";
import { rupeesToPaise } from "@server/shared/money";

import { MEASURE_ANSWER, type ListingQuestion } from "../listing-questions.types";
import { answerFits, type OwnAnswer } from "../bulk/batch-questions";
import { isUnusualPrice } from "../bulk/price-sense";
import { ownValues } from "../fill-facts";
import { FACT, FACT_DECLARATIONS, ORIGIN, type FactKey, type Origin } from "../listing-facts";
import { listingValueRepository } from "../listing-value.repository";
import { productTypeRepository } from "../product-type.repository";
import type { ProductTypeRecord } from "../product-type.types";
import { previousOf, undoChange } from "./chat-undo";
import { originOf, readHoldsAnswer, readHoldsPack, readKey } from "./chat-origin";
import { chatRecordService } from "./chat-record.service";
import { chatRepository, type ChatRow } from "./chat.repository";
import { chatService } from "./chat.service";
import {
  CHAT_AUTHOR, CHAT_MESSAGE, CHAT_MESSAGE_KIND, CHAT_SET_KIND,
  type ChatSetInput, type ChatSetResult, type ChatUndoInput, type ChatUndoPrevious, type ChatUndoResult, type ChatUndoStockRow, type CopyPreviewDTO,
} from "./chat.types";

/**
 * A saved set and its undo (listing-chat D3, D5, D6, D7): the one place a chat changes a product. It decides each answer's origin
 * from the stored read or the source product, never from the device, then makes one catalog change, and writes the message and
 * the undo record after it commits. The device's `setId` makes a resent set a replay.
 */

/** Who is making the set: a member of the shop, or the Bhendi-Bazaar.Com team on its behalf, with the reason the shop will read. */
export interface ChatActor {
  userId: string;
  team: boolean;
  reason?: string;
}

const editorOf = (actor: ChatActor) => ({ userId: actor.userId, team: actor.team });
const authorOf = (actor: ChatActor) => (actor.team ? CHAT_AUTHOR.TEAM : CHAT_AUTHOR.SHOP);

async function typeOf(basis: ProductChangeBasis): Promise<ProductTypeRecord | null> {
  return await productTypeRepository.byKey(basis.productType);
}

/** One question's shape as `answerFits` needs it: its kind and, for a choice, the permitted answers this shop may pick. */
async function questionsFor(type: ProductTypeRecord, orgId: string): Promise<Map<string, Pick<ListingQuestion, "answer" | "options">>> {
  const lists = type.facts.map((fact) => FACT_DECLARATIONS[fact as FactKey]?.list).filter((list): list is string => !!list);
  const options = await listingValueRepository.byLists(lists, orgId);
  const out = new Map<string, Pick<ListingQuestion, "answer" | "options">>();
  for (const key of type.facts) {
    const declaration = FACT_DECLARATIONS[key as FactKey];
    if (declaration) out.set(key, { answer: declaration.answer, options: (declaration.list ? options[declaration.list] ?? [] : []).map(({ key: k, label }) => ({ key: k, label })) });
  }
  for (const measure of type.measures) out.set(measure.key, { answer: MEASURE_ANSWER, options: [] });
  return out;
}

const isMeasure = (type: ProductTypeRecord, key: string) => type.measures.some((m) => m.key === key);

/** Splits checked answers into the facts and measurements of the change, with the origin each carries beyond `product`. */
function intoChange(type: ProductTypeRecord, answers: Record<string, OwnAnswer>, origins: Partial<Record<string, Origin>>): Pick<ProductChange, "facts" | "measurements" | "answerOrigins"> {
  const facts: Record<string, OwnAnswer> = {};
  const measurements: Record<string, number> = {};
  for (const [key, value] of Object.entries(answers)) {
    if (isMeasure(type, key)) measurements[key] = value as number;
    else facts[key] = value;
  }
  return {
    ...(Object.keys(facts).length > 0 ? { facts } : {}),
    ...(Object.keys(measurements).length > 0 ? { measurements } : {}),
    ...(Object.keys(origins).length > 0 ? { answerOrigins: origins } : {}),
  };
}

async function readReply(orgId: string, productId: string, askId: string | undefined): Promise<unknown | null> {
  return askId ? await writingService.usableReplyByKey(readKey(productId, askId), orgId) : null;
}

/** The answers of an ANSWERS set, each checked against what this product's type permits (D3) and given its server-decided origin. */
async function answersChange(orgId: string, basis: ProductChangeBasis, input: ChatSetInput): Promise<Pick<ProductChange, "facts" | "measurements" | "answerOrigins">> {
  const answers = input.answers ?? {};
  if (Object.keys(answers).length === 0) return {};
  const type = await typeOf(basis);
  if (!type) throw new DomainError(CHAT_MESSAGE.CATEGORY_FIRST, { field: "answers" });
  const asked = await questionsFor(type, orgId);
  const origins: Partial<Record<string, Origin>> = {};
  const replies = new Map<string, unknown | null>();
  for (const [key, value] of Object.entries(answers)) {
    const question = asked.get(key);
    if (!question) throw new DomainError(CHAT_MESSAGE.NOT_ASKED, { field: key });
    if (!answerFits(question, value)) throw new DomainError(CHAT_MESSAGE.UNREADABLE, { field: key });
    const askId = input.sources?.[key]?.askId;
    if (askId && !replies.has(askId)) replies.set(askId, await readReply(orgId, basis.id, askId));
    const origin = originOf(!!askId && readHoldsAnswer(replies.get(askId), key, value));
    if (origin !== ORIGIN.PRODUCT) origins[key] = origin;
  }
  return intoChange(type, answers, origins);
}

/** The numbers of a NUMBERS set (D7): money as rupees for the catalog command to convert, weight in kilograms, the pack as a fact. */
async function numbersChange(orgId: string, basis: ProductChangeBasis, input: ChatSetInput): Promise<ProductChange | ChatSetResult> {
  const n = input.numbers ?? {};
  const change: ProductChange = { seenVersion: input.seenVersion };
  if (n.price !== undefined) change.price = n.price;
  if (n.mrp !== undefined) change.mrp = n.mrp;
  if (n.weightGrams !== undefined) change.weightKg = n.weightGrams / 1000;
  if (n.stock) {
    const held = new Map(basis.stock.map((row) => [row.orgAddressId, row.quantity]));
    // A product on sale moves stock by compare-and-set against what the shop saw, so a row it holds needs that count (Invariant 6).
    if (basis.onSale && n.stock.some((row) => held.has(row.orgAddressId) && row.seenQuantity === undefined)) throw new ConflictError(CHAT_MESSAGE.STOCK_UNSEEN, { field: "stock" });
    change.stock = n.stock;
  }
  if (n.packQuantity !== undefined) {
    const type = await typeOf(basis);
    if (!type?.facts.includes(FACT.PACK_QUANTITY)) throw new DomainError(CHAT_MESSAGE.NO_PACK_OF, { field: "packQuantity" });
    const held = !!n.askId && readHoldsPack(await readReply(orgId, basis.id, n.askId), n.packQuantity);
    change.facts = { [FACT.PACK_QUANTITY]: n.packQuantity };
    if (held) change.answerOrigins = { [FACT.PACK_QUANTITY]: ORIGIN.ASSISTANT };
  }
  if (!n.confirmUnusual) {
    for (const field of ["price", "mrp"] as const) {
      const amount = n[field];
      if (amount === undefined) continue;
      const ranges = basis.categoryId ? await productService.priceRanges([basis.categoryId]) : new Map();
      const range = basis.categoryId ? ranges.get(basis.categoryId) : null;
      if (isUnusualPrice(rupeesToPaise(amount), range)) return { status: "unusual", field, category: range?.name ?? null };
    }
  }
  return change;
}

/** What "Copy answers" would do from `source` to this product, in keys (D6). Pure but for the reads it is handed. */
function copyPlan(type: ProductTypeRecord, basis: ProductChangeBasis, source: ProductChangeBasis, asked: Map<string, Pick<ListingQuestion, "answer" | "options">>) {
  const mine = { ...ownValues(basis.facts).values, ...ownValues(basis.measurements).values };
  const theirs = { ...ownValues(source.facts).values, ...ownValues(source.measurements).values };
  const copies: Record<string, OwnAnswer> = {};
  const replaces: string[] = [];
  const lacks: string[] = [];
  for (const key of [...type.facts, ...type.measures.map((m) => m.key)]) {
    const question = asked.get(key);
    const value = theirs[key];
    if (value === undefined || !question || !answerFits(question, value)) {
      if (mine[key] === undefined) lacks.push(key);
      continue;
    }
    if (mine[key] === value) continue;
    copies[key] = value;
    if (mine[key] !== undefined) replaces.push(key);
  }
  return { copies, replaces, lacks };
}

async function sourceOf(orgId: string, basis: ProductChangeBasis, fromProductId: string) {
  if (fromProductId === basis.id) throw new DomainError(CHAT_MESSAGE.OWN_PRODUCT, { field: "fromProductId" });
  // Another shop's product reads as missing (D6).
  return await productChangeService.changeBasis(fromProductId, orgId);
}

/** The names the device words a copy with, and the answers that fit. */
async function preview(orgId: string, basis: ProductChangeBasis, source: ProductChangeBasis, type: ProductTypeRecord | null) {
  const asked = type ? await questionsFor(type, orgId) : new Map();
  return { type, plan: type ? copyPlan(type, basis, source, asked) : { copies: {}, replaces: [], lacks: [] } };
}

async function categoryName(id: string | null): Promise<string | null> {
  return id ? ((await categoryService.getCategories()).find((c) => c.id === id)?.name ?? null) : null;
}

async function chatFor(orgId: string, productId: string): Promise<ChatRow> {
  return await chatService.ensure(orgId, productId);
}

/** A change by the team, on a draft or a product on sale, is audited with its reason, as every team edit is (product-form D11). */
async function save(actor: ChatActor, basis: ProductChangeBasis, change: ProductChange): Promise<{ version: number }> {
  const run = () => productChangeService.saveChange(basis, change, editorOf(actor));
  return actor.team && actor.reason ? await productTeamService.audited(basis.id, actor.userId, actor.reason, run) : await run();
}

/**
 * The winner's message is written after its commit (D1), so a loser that met the winner's version can look before it
 * exists. A few short looks cover that gap; a set that truly lost to someone else's edit finds nothing and keeps its conflict.
 */
async function winnersMessage(setId: string) {
  for (let look = 0; look < 5; look++) {
    const found = await chatRepository.messageBySetId(setId);
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  return null;
}

export const chatSetService = {
  /** `POST …/chat/sets` (D3). */
  async save(orgId: string, productId: string, input: ChatSetInput, actor: ChatActor): Promise<ChatSetResult> {
    const chat = await chatFor(orgId, productId);
    const seen = await chatRepository.messageBySetId(input.setId);
    if (seen) {
      if (seen.chatId !== chat.id) throw new ConflictError(CHAT_MESSAGE.SET_ID_TAKEN, { field: "setId" });
      const undo = await chatRepository.undoOf(chat.id);
      const version = undo?.messageId === seen.id ? undo.version : (await productChangeService.changeBasis(productId, orgId)).version;
      return { status: "saved", version, facts: seen.facts, messageId: seen.id, undoAvailable: undo?.messageId === seen.id, replayed: true };
    }

    const basis = await productChangeService.changeBasis(productId, orgId);
    let change: ProductChange = { seenVersion: input.seenVersion };
    let keys: string[] = [];
    if (input.setKind === CHAT_SET_KIND.NUMBERS) {
      const made = await numbersChange(orgId, basis, input);
      if ("status" in made) return made;
      change = made;
      const n = input.numbers ?? {};
      keys = [...(n.price !== undefined ? ["price"] : []), ...(n.mrp !== undefined ? ["mrp"] : []), ...(n.stock ? ["stock"] : []), ...(n.weightGrams !== undefined ? ["weight"] : []), ...(n.packQuantity !== undefined ? [FACT.PACK_QUANTITY] : [])];
    } else if (input.setKind === CHAT_SET_KIND.COPY) {
      const source = await sourceOf(orgId, basis, input.fromProductId!);
      const { type, plan } = await preview(orgId, basis, source, await typeOf(basis));
      const wanted = input.keys ? Object.fromEntries(Object.entries(plan.copies).filter(([key]) => input.keys!.includes(key))) : plan.copies;
      if (!type || Object.keys(wanted).length === 0) throw new DomainError(CHAT_MESSAGE.NOTHING_TO_COPY, { field: "fromProductId" });
      change = { seenVersion: input.seenVersion, ...intoChange(type, wanted, Object.fromEntries(Object.keys(wanted).map((key) => [key, ORIGIN.COPY]))) };
      keys = Object.keys(wanted);
    } else {
      const named = input.fields ?? {};
      change = { seenVersion: input.seenVersion, ...(await answersChange(orgId, basis, input)), ...(Object.keys(named).length > 0 ? { fields: named } : {}) };
      keys = [...Object.keys(named), ...Object.keys(input.answers ?? {})];
    }

    const { previous, stock } = previousOf(basis, change, input.setKind, keys);
    let saved: { version: number };
    try {
      saved = await save(actor, basis, change);
    } catch (error) {
      // The same set sent twice at once: the loser meets the winner's version, and is answered from the winner's line.
      const won = error instanceof ConflictError ? await winnersMessage(input.setId) : null;
      if (won && won.chatId === chat.id) return await chatSetService.save(orgId, productId, input, actor);
      throw error;
    }

    // After the commit, in their own statements, and never failing it (D1): without them the set still shows, with no Undo.
    const messageId = await chatRecordService.recordMessage({
      productId, authorKind: authorOf(actor), authorId: actor.userId, kind: CHAT_MESSAGE_KIND.SAVED_SET, facts: keys, setKind: input.setKind, setId: input.setId,
    });
    let undoAvailable = false;
    if (messageId) {
      try {
        await chatRepository.replaceUndo(chat.id, { messageId, previous, stock, version: saved.version });
        undoAvailable = true;
      } catch (error) {
        console.error("[chat] undo record not written", { productId, error });
      }
    }
    return { status: "saved", version: saved.version, facts: keys, messageId, undoAvailable, replayed: false };
  },

  /** `POST …/chat/undo`: the last saved set only, and only while the product is as that set left it (Q3). */
  async undo(orgId: string, productId: string, input: ChatUndoInput, actor: ChatActor): Promise<ChatUndoResult> {
    const chat = await chatRepository.byProduct(productId, orgId);
    if (!chat) throw new NotFoundError("Product not found");
    const held = await chatRepository.undoOf(chat.id);
    // Not the one the chat holds: another member's later set, or one already undone (Q3).
    if (!held || held.messageId !== input.messageId || input.seenVersion !== held.version) throw new ConflictError(CHAT_MESSAGE.UNDO_REFUSED);
    const previous = held.previous as ChatUndoPrevious;
    const basis = await productChangeService.changeBasis(productId, orgId);

    // Claimed first, so a second tap cannot run the same Undo; given back when the save is refused.
    if (!(await chatRepository.claimUndo(chat.id, held.messageId))) throw new ConflictError(CHAT_MESSAGE.UNDO_REFUSED);
    let saved: { version: number };
    try {
      saved = await save(actor, basis, undoChange(previous, (held.stock as ChatUndoStockRow[] | null) ?? null, held.version));
    } catch (error) {
      await chatRepository.replaceUndo(chat.id, { messageId: held.messageId, previous: held.previous as object, stock: (held.stock as object | null) ?? null, version: held.version }).catch(() => undefined);
      // The save compares on the version the set returned and each stock row on the count it saved, so a change since is a conflict;
      // Undo is no longer possible, whatever the save's own words were.
      if (error instanceof ConflictError) throw new ConflictError(CHAT_MESSAGE.UNDO_REFUSED);
      throw error;
    }
    const messageId = await chatRecordService.recordMessage({
      productId, authorKind: authorOf(actor), authorId: actor.userId, kind: CHAT_MESSAGE_KIND.UNDONE_SET, facts: previous.keys, setKind: previous.setKind,
    });
    return { version: saved.version, facts: previous.keys, messageId };
  },

  /** `GET …/chat/copy-preview?from=` (D6): what Copy answers would copy, replace and lack. Reads only. */
  async copyPreview(orgId: string, productId: string, fromProductId: string): Promise<CopyPreviewDTO> {
    const basis = await productChangeService.changeBasis(productId, orgId);
    const source = await sourceOf(orgId, basis, fromProductId);
    const { plan } = await preview(orgId, basis, source, await typeOf(basis));
    return {
      from: { id: source.id, name: source.name, category: await categoryName(source.categoryId) },
      copies: Object.keys(plan.copies),
      replaces: plan.replaces,
      lacks: plan.lacks,
      sameCategory: source.categoryId !== null && source.categoryId === basis.categoryId,
    };
  },
};

