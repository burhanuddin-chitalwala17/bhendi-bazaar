import { AsyncLocalStorage } from "node:async_hooks";
import type { SqlCommenterPlugin } from "@prisma/client/runtime/client";
import { QUIET_TAG, statementWrites, type StatementWrite } from "@server/shared/table-writes";

/** A draft's own tables: a write to one of these inside the scope clears no cached read (ADR-0088 D8). */
export const QUIET_TABLES: ReadonlySet<string> = new Set(["Product", "ProductMedia", "ProductStock", "ProductValue", "ProductValueSet", "ProductMeasure"]);

// Every other bb_ function is either fanned out over many products by its callers or writes tables it does not name.
const QUIET_FUNCTION = "bb_write_answers";

// An existing asset may be on sale elsewhere, so only a fresh upload is quiet; an upsert may update one.
const isQuiet = ({ verb, table }: StatementWrite, sql: string): boolean =>
  (verb === "INSERT" && table === "MediaAsset" && !/\bON\s+CONFLICT\b[\s\S]*\bDO\s+UPDATE\b/i.test(sql)) ||
  verb === QUIET_FUNCTION ||
  (QUIET_TABLES.has(table) && !verb.startsWith("bb_"));

// Writes the parse cannot name: refused, because the scope must fail closed (H4).
const UNPARSED = /\b(?:MERGE|TRUNCATE|COPY|CALL)\b|\b(?:UPDATE|DELETE\s+FROM)\s+ONLY\b/i;
const WRITE_KEYWORD = /\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\b/gi;
const NOT_A_WRITE = /\b(?:FOR\s+(?:NO\s+KEY\s+)?UPDATE|DO\s+UPDATE)\b/gi;
const FUNCTION_CALL = /"?\b(bb_\w+)"?\s*\(/gi;

/** The writes in `sql` the quiet scope refuses, as `VERB "Table"`, or `unparsed write`. */
export const refusedWrites = (sql: string): string[] => {
  const writes = statementWrites(sql);
  const refused = writes.filter((write) => !isQuiet(write, sql)).map(({ verb, table }) => `${verb} "${table}"`);
  const keywords = sql.replace(NOT_A_WRITE, "").match(WRITE_KEYWORD)?.length ?? 0;
  if (UNPARSED.test(sql) || keywords > writes.filter((w) => !w.verb.startsWith("bb_")).length) refused.push("unparsed write");
  for (const [, fn] of sql.matchAll(FUNCTION_CALL)) {
    if (fn.toLowerCase() !== QUIET_FUNCTION && !refused.some((r) => r.startsWith(`${fn.toLowerCase()} `))) refused.push(`${fn.toLowerCase()}()`);
  }
  return refused;
};

export class QuietWriteRefused extends Error {
  constructor(readonly productId: string, readonly writes: readonly string[]) {
    super(`A quiet draft write for ${productId} refused: ${writes.join(", ")}`);
    this.name = "QuietWriteRefused";
  }
}

interface Scope {
  productId: string;
  refused: string[];
}

// On globalThis, like table-writes' registry: the client is cached there across hot reloads and bundle copies.
const KEY = Symbol.for("bhendi-bazaar.quiet-writes");
const registry = globalThis as unknown as { [KEY]?: AsyncLocalStorage<Scope> };
const scope = (registry[KEY] ??= new AsyncLocalStorage<Scope>());

/**
 * Registered on the Prisma client: inside a scope it refuses a statement before it runs unless every write is quiet,
 * and tags the rest. It must refuse here, not in `noteStatement`, which only hears statements that already ran.
 */
export const quietWritesPlugin: SqlCommenterPlugin = ({ sql }) => {
  const current = scope.getStore();
  if (!current) return {};
  // No SQL to read (Accelerate renders it remotely) means nothing can be proved quiet.
  const refused = sql === undefined ? ["unrendered statement"] : refusedWrites(sql);
  if (refused.length === 0) return QUIET_TAG;
  current.refused.push(...refused);
  throw new QuietWriteRefused(current.productId, refused);
};

/** Run `fn` inside the scope with no retry. A refusal rejects `fn`, even one `fn` caught and committed past. */
export const inQuietScope = <T>(productId: string, fn: () => Promise<T>): Promise<T> => {
  const store: Scope = { productId, refused: [] };
  // Awaited inside: a Prisma promise runs only when `.then` is called, which must happen within the scope.
  return scope.run(store, async () => {
    const result = await fn();
    if (store.refused.length > 0) throw new QuietWriteRefused(productId, store.refused);
    return result;
  });
};

/**
 * Run a draft's save so its statements clear no cached read. `fn` must be one transaction: a refusal rolls it back,
 * and it runs once more outside the scope, loud (listing-drafts D9).
 */
export async function quietDraftWrites<T>(productId: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await inQuietScope(productId, fn);
  } catch (error) {
    if (!(error instanceof QuietWriteRefused)) throw error;
    console.warn("[quiet-writes] retried loud", { productId, writes: error.writes });
    return scope.exit(async () => await fn());
  }
}
