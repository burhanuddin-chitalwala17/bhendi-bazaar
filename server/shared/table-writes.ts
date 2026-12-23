/**
 * Which tables a SQL statement reads or writes, and who wants to hear about writes. The prisma
 * client reports every statement here; the storefront cache listens and clears what a write
 * made stale (ADR-0065). The registry lives on globalThis because a Next server can load this
 * module more than once (one copy per bundle) and every copy must reach the same listeners.
 */

const WRITE = /\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(?:"public"\.)?"(\w+)"/gi;
const READ = /\b(?:FROM|JOIN)\s+(?:"public"\.)?"(\w+)"/gi;

type Listener = (tables: ReadonlySet<string>) => void;
const KEY = Symbol.for("bhendi-bazaar.table-writes");
const registry = globalThis as unknown as { [KEY]?: Listener[] };
const listeners = (): Listener[] => (registry[KEY] ??= []);

const matches = (pattern: RegExp, sql: string): Set<string> =>
  new Set([...sql.matchAll(pattern)].map((m) => m[1]));

/**
 * Database functions that write tables their call does not name (listing-model/dynamic-form Q16): a product's
 * answers are written by these, so a call must clear what reads ProductValue (review B3).
 */
const FUNCTION_WRITES = /"?\b(bb_(?:write_answers|write_inherited|rederive_answers))"?\s*\(/gi;

/** One write a statement makes: `verb` is INSERT, UPDATE, DELETE, or the database function's name. */
export interface StatementWrite {
  verb: string;
  table: string;
}

/** Each write the statement makes. `FOR UPDATE` and `DO UPDATE SET` name no table, so they are not writes here. */
export const statementWrites = (sql: string): StatementWrite[] => [
  ...[...sql.matchAll(WRITE)].map((m) => ({ verb: m[1].split(/\s/)[0].toUpperCase(), table: m[2] })),
  ...[...sql.matchAll(FUNCTION_WRITES)].map((m) => ({ verb: m[1].toLowerCase(), table: "ProductValue" })),
];

export const tablesWritten = (sql: string): Set<string> => new Set(statementWrites(sql).map((w) => w.table));

/** The comment a statement made inside a quiet draft scope carries (`quiet-writes.ts`, ADR-0088 D8). */
export const QUIET_TAG = { quiet: "draft" } as const;
// Prisma appends tags as one sorted, comma-joined comment, so another plugin's key may sit either side of ours.
const QUIET_COMMENT = new RegExp(`/\\*[^*]*\\b${Object.entries(QUIET_TAG).map(([k, v]) => `${k}='${v}'`).join()}[^*]*\\*/$`);

/** Tables the statement reads, for the test that holds each cached read to the tables it declares. */
export const tablesRead = (sql: string): Set<string> => matches(READ, sql);

export function onTableWrites(listener: Listener): () => void {
  listeners().push(listener);
  return () => {
    const all = listeners();
    const at = all.indexOf(listener);
    if (at >= 0) all.splice(at, 1);
  };
}

/**
 * Tell the listeners these tables changed, by name. For a command whose statements ran quiet (a draft's save)
 * and that then changes what buyers read, so no cached read of a child table alone is left stale (listing-drafts D12).
 */
export function noteTables(tables: Iterable<string>): void {
  const written = new Set(tables);
  if (written.size === 0) return;
  for (const listener of listeners()) listener(written);
}

/** Called by the prisma client for every statement it runs. A quiet statement clears nothing. */
export function noteStatement(sql: string): void {
  const all = listeners();
  if (all.length === 0 || QUIET_COMMENT.test(sql)) return;
  const written = tablesWritten(sql);
  if (written.size === 0) return;
  for (const listener of all) listener(written);
}
