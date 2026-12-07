#!/usr/bin/env node
// Social selling build: which units are done, running, stale, stopped and ready to start.
// Reads only the Pending table, the unit reports' Status lines and the claims, so a round session stays cheap
// (scripts/lanes/run.mjs). Prints; writes nothing; `--json` for the runner.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SPEC = join(ROOT, "docs/specs/social-selling");
const HANDOFF = join(SPEC, "handoff");
const TOTAL_UNITS = 81;
const BUILT_BEFORE_HANDOFF = 29; // the Done table in build-handoff.md; none of them is in Pending
const STALE_HOURS = Number(process.env.STALE_HOURS ?? 6);

const key = (short, n) => `${short} U${n}`;
const file = (k) => k.toLowerCase().replace(" u", "-u");

// A bare "U4" after "inbox-core U3" belongs to inbox-core; before any name it is the unit's own.
function parseAfter(own, text) {
  const deps = [];
  let current = own;
  for (const part of text.replace(/^after\s+/i, "").split(/,|\band\b/)) {
    if (!part.trim()) continue;
    const m = part.trim().match(/^(?:([a-z][a-z/-]*)\s+)?U(\d+)$/);
    if (!m) throw new Error(`Cannot read the after mark of ${own}: "${part.trim()}"`);
    if (m[1]) current = m[1].split("/").pop(); // ai-images/social-posts is social-posts here
    deps.push(key(current, m[2]));
  }
  return deps;
}

const handoffDoc = readFileSync(join(SPEC, "build-handoff.md"), "utf8");
const pendingSection = handoffDoc.split(/^## Pending/m)[1].split(/^## /m)[0];
const pending = new Map();
for (const line of pendingSection.split("\n")) {
  const cells = line.split("|").map((c) => c.trim());
  const m = cells[1]?.match(/^([a-z][a-z-]*) U(\d+)$/);
  if (m) pending.set(key(m[1], m[2]), parseAfter(m[1], cells[3] ?? ""));
}

function status(k) {
  const report = join(HANDOFF, `${file(k)}.md`);
  if (!existsSync(report)) return null;
  return readFileSync(report, "utf8").match(/\*\*Status:\*\*\s*(\w+)/i)?.[1]?.toLowerCase() ?? "unknown";
}

function claimedHoursAgo(k) {
  const claim = join(HANDOFF, "claims", file(k));
  if (!existsSync(claim)) return null;
  const at = execFileSync("git", ["log", "-1", "--format=%ct", "--", claim], { cwd: ROOT, encoding: "utf8" }).trim();
  return at ? (Date.now() / 1000 - Number(at)) / 3600 : 0;
}

// Anything not in Pending was built before the handoff (its Done table).
const isDone = (k) => !pending.has(k) || status(k) === "done";

const out = { done: [], stopped: [], running: [], stale: [], ready: [], blocked: [], claimedButStartable: [] };
for (const [k, deps] of pending) {
  const s = status(k);
  if (s === "done") out.done.push(k);
  else if (s === "stopped") out.stopped.push(k);
  else {
    const hours = claimedHoursAgo(k);
    const depsDone = deps.every(isDone);
    if (hours !== null) {
      (hours > STALE_HOURS ? out.stale : out.running).push(`${k} (claimed ${hours.toFixed(1)} h ago)`);
      if (depsDone) out.claimedButStartable.push(k);
    } else if (depsDone) out.ready.push(k);
    else out.blocked.push(`${k} (waits for ${deps.filter((d) => !isDone(d)).join(", ")})`);
  }
}

// For scripts/lanes/run.mjs: unit names only, and which claimed units could be re-claimed if their builder is gone.
if (process.argv.includes("--json")) {
  const bare = (list) => list.map((s) => s.replace(/ \(.*$/, ""));
  console.log(JSON.stringify({
    done: BUILT_BEFORE_HANDOFF + out.done.length,
    total: TOTAL_UNITS,
    pendingLeft: pending.size - out.done.length,
    stopped: out.stopped,
    stale: bare(out.stale),
    running: bare(out.running),
    ready: out.ready,
    claimedButStartable: out.claimedButStartable,
  }));
  process.exit(0);
}

console.log(`Done: ${BUILT_BEFORE_HANDOFF + out.done.length} of ${TOTAL_UNITS}`);
for (const [label, list] of [
  ["STOPPED (owner must look)", out.stopped],
  [`STALE (claimed > ${STALE_HOURS} h, no report)`, out.stale],
  ["RUNNING", out.running],
  ["READY", out.ready],
  ["BLOCKED", out.blocked],
]) {
  console.log(`\n${label}: ${list.length}`);
  for (const item of list) console.log(`  ${item}`);
}
