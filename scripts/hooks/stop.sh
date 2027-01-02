#!/usr/bin/env bash
# Stop hook. Before the agent's turn ends: the typecheck, the tests related to what changed, and
# the one process rule a hook can see — a wire type changed, so CONTRACTS.md moved too. On failure it
# blocks the stop and hands the reason back; the harness caps consecutive blocks, so a genuinely
# stuck failure still surfaces to the person.
set -u
cd "$(dirname "$0")/../.." || exit 0

CHANGED=$( { git diff --name-only HEAD; git ls-files --others --exclude-standard; } 2>/dev/null | sort -u)
CODE=$(printf '%s\n' "$CHANGED" | grep -E '^(src|server|prisma|worker)/.*\.(ts|tsx|prisma|sql)$' || true)
[ -z "$CODE" ] && exit 0

block() {
  node -e 'const r=process.argv[1];process.stdout.write(JSON.stringify({decision:"block",reason:r}))' "$1"
  exit 0
}

TSC=$(npx tsc --noEmit -p . 2>&1 | grep -v "npm warn" | head -20)
[ -n "$TSC" ] && block "tsc --noEmit fails:
$TSC"

# vitest picks the suites that import the changed modules; the full suite stays in CI.
RELATED=$(printf '%s\n' "$CODE" | grep -E '\.(ts|tsx)$' | tr '\n' ' ')
if [ -n "$RELATED" ]; then
  # The JSON reporter, because the dot reporter's failure summary crashes on Node < 21 (Map.groupBy)
  # and the failure text never reaches us.
  REPORT=$(mktemp)
  npx vitest related $RELATED --run --reporter=json --outputFile="$REPORT" >/dev/null 2>&1
  if [ $? -ne 0 ]; then
    FAILED=$(node -e '
      try {
        const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
        const lines = [];
        for (const s of r.testResults) {
          const name = s.name.replace(process.cwd() + "/", "");
          const failed = s.assertionResults.filter((a) => a.status === "failed");
          for (const a of failed) lines.push(name + " > " + a.fullName + "\n    " + (a.failureMessages[0] || "").split("\n")[0]);
          if (!failed.length && s.status !== "passed") lines.push(name + " (suite failed to run) " + (s.message || "").split("\n")[0]);
        }
        console.log(lines.slice(0, 30).join("\n"));
      } catch (e) { console.log("vitest failed and wrote no readable report: " + e.message); }
    ' "$REPORT")
    rm -f "$REPORT"
    block "tests related to the changed files fail:
$FAILED"
  fi
  rm -f "$REPORT"
fi

# A DTO or schema moved, so CONTRACTS.md moves with it and the commit carries [CONTRACT] (ADR-0078).
if printf '%s\n' "$CHANGED" | grep -qE '^(server/[a-z-]+/[^/]*\.types\.ts|src/lib/validation/schemas/.*\.ts)$'; then
  if git diff --quiet HEAD -- docs/CONTRACTS.md docs/contracts && ! printf '%s\n' "$CHANGED" | grep -qE '^docs/(CONTRACTS\.md|contracts/)'; then
    block "a wire type or schema changed but neither docs/CONTRACTS.md nor docs/contracts/ did. Record the shape in its domain's docs/contracts/<domain>.md and flag the commit subject [CONTRACT] — or say in the commit body why this is not a contract change."
  fi
fi

exit 0
