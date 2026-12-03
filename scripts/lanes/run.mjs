#!/usr/bin/env node
// Builds the social-selling units on this Mac, one headless Claude session per unit, until none is left
// (handoff/local-lane.md). No model decides what runs: scripts/social-round.mjs does, so the runner costs no
// tokens. At most LANES sessions at once, because ten together spent the 5-hour usage limit in an hour (#102).
//
//   node scripts/lanes/run.mjs                      LANES=3, opus, $8 a session, 7 sessions a unit at most
//   RECLAIM="audience U1,audience U2" node ...      also builds units another builder claimed and left
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const MAIN = join(dirname(fileURLToPath(import.meta.url)), "../..");
const ROOT = process.env.LANES_ROOT ?? join(MAIN, "../lanes");
const LANES = Number(process.env.LANES ?? 3);
const MODEL = process.env.MODEL ?? "claude-opus-5-5";
const BUDGET = process.env.UNIT_BUDGET_USD ?? "8";
const LIMIT_WAIT_MIN = Number(process.env.LIMIT_WAIT_MIN ?? 20);
const MAX_RESUMES = 6;
const RECLAIM = new Set((process.env.RECLAIM ?? "").split(",").map((s) => s.trim()).filter(Boolean));
const BRANCH = "meta-whatsapp-connector";
const CONTROL = join(ROOT, "control");
const STATE = join(ROOT, "state.json");
const LOG = join(ROOT, "runner.log");
const NODE_BIN = execFileSync("bash", ["-c", 'ls -d "$HOME"/.nvm/versions/node/v22*/bin | sort -V | tail -1'], { encoding: "utf8" }).trim();

mkdirSync(join(ROOT, "logs"), { recursive: true });
const log = (msg) => {
  const line = `${new Date().toISOString()} ${msg}`;
  console.log(line);
  appendFileSync(LOG, line + "\n");
};
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const file = (unit) => unit.toLowerCase().replace(" u", "-u");

// lane -> { unit, sessionId, resumes, resumeAt, pid }; survives a restart of the runner.
const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
const save = () => writeFileSync(STATE, JSON.stringify(state, null, 2));
const live = new Map(); // lane -> child process

function round() {
  if (!existsSync(CONTROL)) git(MAIN, "worktree", "add", "-q", "--detach", CONTROL, `origin/${BRANCH}`);
  git(CONTROL, "fetch", "-q", "origin", BRANCH);
  git(CONTROL, "checkout", "-q", "--detach", `origin/${BRANCH}`);
  return JSON.parse(execFileSync(join(NODE_BIN, "node"), ["scripts/social-round.mjs", "--json"], { cwd: CONTROL, encoding: "utf8" }));
}

/** Pushes the claims as one commit; false when the push lost a race, so the next tick decides again. */
function claim(units) {
  for (const unit of units) {
    writeFileSync(join(CONTROL, "docs/specs/social-selling/handoff/claims", file(unit)),
      `claimed by the local lane runner, ${new Date().toISOString().slice(0, 10)}\n`);
  }
  git(CONTROL, "add", "docs/specs/social-selling/handoff/claims");
  // The unit list goes in the body: six names overrun the 120-character subject limit (ADR-0078).
  git(CONTROL, "commit", "-q", "-m", `social-selling: claim ${units.length} unit${units.length === 1 ? "" : "s"} (local lanes)`, "-m", units.join(", "));
  try {
    git(CONTROL, "push", "-q", "origin", `HEAD:${BRANCH}`);
    return true;
  } catch {
    log(`claim push lost a race for ${units.join(", ")}; trying again next tick`);
    return false;
  }
}

function laneEnv(lane) {
  const env = { ...process.env };
  delete env.MIGRATE_DATABASE_URL;
  delete env.CREDENTIAL_KEYS;
  return {
    ...env,
    PATH: `${NODE_BIN}:${process.env.PATH}`,
    DATABASE_URL: `postgresql://postgres@localhost:${5440 + lane}/bhendi_bazaar_ci`,
    VITEST_MAX_WORKERS: "2",
    LANE: String(lane),
  };
}

const PROMPT = (unit, lane) => {
  const [short, n] = unit.split(" U");
  return `Build ${short} unit ${n}. You are local lane ${lane}. Read docs/specs/social-selling/handoff/local-lane.md first: ` +
    `it replaces the environment, checkout and push steps of docs/specs/social-selling/handoff/social-selling.md, which you then follow. ` +
    `This unit's claim is already pushed: do not claim it again.`;
};
const RESUME = "Continue the unit from where you stopped. If it is already committed and pushed with its handoff report, say so and stop.";

function start(lane, unit, sessionId) {
  const tree = join(ROOT, `lane${lane}`);
  const args = ["-p", sessionId ? RESUME : PROMPT(unit, lane), "--permission-mode", "auto", "--model", MODEL,
    "--max-budget-usd", BUDGET, "--output-format", "json"];
  if (sessionId) args.push("--resume", sessionId);
  const out = join(ROOT, "logs", `${file(unit)}.json`);
  const child = spawn("claude", args, { cwd: tree, env: laneEnv(lane), stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  child.stdout.on("data", (d) => (stdout += d));
  child.stderr.on("data", (d) => appendFileSync(join(ROOT, "logs", `${file(unit)}.err`), d));
  child.on("exit", (code) => {
    appendFileSync(out, stdout + "\n");
    live.delete(lane);
    finished(lane, code, stdout);
  });
  live.set(lane, child);
  state[lane] = { ...(state[lane] ?? {}), unit, pid: child.pid };
  save();
  log(`lane ${lane}: ${sessionId ? "resumed" : "started"} ${unit}`);
}

function finished(lane, code, stdout) {
  const s = state[lane];
  let result = {};
  try { result = JSON.parse(stdout.trim().split("\n").pop()); } catch { /* not JSON: a crash */ }
  s.sessionId = result.session_id ?? s.sessionId;
  const cost = result.total_cost_usd ? ` $${result.total_cost_usd.toFixed(2)}` : "";
  const report = join(ROOT, `lane${lane}`, "docs/specs/social-selling/handoff", `${file(s.unit)}.md`);
  const status = existsSync(report) ? readFileSync(report, "utf8").match(/\*\*Status:\*\*\s*(\w+)/i)?.[1]?.toLowerCase() : null;
  const pushed = (() => {
    try { git(join(ROOT, `lane${lane}`), "fetch", "-q", "origin", BRANCH); return git(join(ROOT, `lane${lane}`), "log", "--oneline", `origin/${BRANCH}..HEAD`) === ""; }
    catch { return false; }
  })();
  if ((status === "done" || status === "stopped") && pushed) {
    log(`lane ${lane}: ${s.unit} ${status}${cost}`);
    delete state[lane];
  } else if (s.resumes >= MAX_RESUMES) {
    // A spent session budget resumes like any early end (owner, 2026-12-04); MAX_RESUMES is the hard stop.
    log(`lane ${lane}: ${s.unit} unfinished (${result.subtype ?? `exit ${code}`}, ${s.resumes ?? 0} resumes)${cost}; lane parked for the owner, session ${s.sessionId}`);
    s.parked = true;
  } else {
    const limited = /usage limit|rate.?limit|overloaded/i.test(JSON.stringify(result.subtype ?? "") + (result.result ?? ""));
    const spent = /budget/i.test(result.subtype ?? "");
    s.resumes = (s.resumes ?? 0) + 1;
    s.resumeAt = Date.now() + (limited ? LIMIT_WAIT_MIN * 60_000 : 30_000);
    log(`lane ${lane}: ${s.unit} ended unfinished (exit ${code}${limited ? ", usage limit" : spent ? ", session budget spent" : ""})${cost}; resuming ${limited ? `in ${LIMIT_WAIT_MIN} min` : "now"}`);
  }
  save();
}

function prepare(lane) {
  execFileSync("bash", [join(MAIN, "scripts/lanes/setup-lane.sh"), String(lane), "--fresh"], { stdio: ["ignore", "ignore", "pipe"] });
}

async function tick() {
  // Resume what a limit or an early end interrupted, before starting anything new.
  for (let lane = 1; lane <= LANES; lane++) {
    const s = state[lane];
    if (s && !live.has(lane) && !s.parked && (s.resumeAt ?? 0) <= Date.now()) start(lane, s.unit, s.sessionId);
  }
  const free = [];
  for (let lane = 1; lane <= LANES; lane++) if (!state[lane]) free.push(lane);
  const r = round();
  const mine = new Set(Object.values(state).map((s) => s.unit));
  const candidates = [...r.ready, ...r.claimedButStartable.filter((u) => RECLAIM.has(u) && !mine.has(u))];
  const busy = Object.values(state).some((s) => !s.parked);
  if (!busy && candidates.length === 0) {
    log(`nothing to start and nothing running: ${r.done} of ${r.total} done, ${r.pendingLeft} pending` +
      (r.running.length ? `; claimed elsewhere: ${r.running.join(", ")}` : "") +
      (r.stale.length ? `; stale: ${r.stale.join(", ")}` : "") + (r.stopped.length ? `; STOPPED: ${r.stopped.join(", ")}` : ""));
    return false;
  }
  const picks = candidates.slice(0, free.length);
  if (picks.length && claim(picks)) {
    picks.forEach((unit, i) => {
      const lane = free[i];
      try {
        prepare(lane);
        state[lane] = { unit, resumes: 0 };
        start(lane, unit, null);
      } catch (e) {
        log(`lane ${lane}: could not prepare for ${unit}: ${String(e.stderr ?? e.message).trim().split("\n").pop()}`);
      }
    });
  }
  return true;
}

log(`runner up: ${LANES} lanes, ${MODEL}, $${BUDGET} a session, ${MAX_RESUMES + 1} sessions a unit at most${RECLAIM.size ? `, reclaiming ${[...RECLAIM].join(", ")}` : ""}`);
for (;;) {
  let keepGoing = true;
  try { keepGoing = await tick(); } catch (e) { log(`tick failed: ${e.message.split("\n")[0]}`); }
  if (!keepGoing && live.size === 0) break;
  await new Promise((r) => setTimeout(r, 60_000));
}
log("runner done");
