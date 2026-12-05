#!/usr/bin/env bash
# One local build lane (handoff/local-lane.md): a worktree on branch lane-<n> at the tip of the feature branch,
# its own node_modules, and its own Postgres on port 5440+<n>. The database is named bhendi_bazaar_ci because
# the test helpers accept no other local name (tests/helpers/test-db.ts), so lanes are told apart by port.
# Idempotent. `--fresh` also moves the worktree to the branch tip and recreates the database; the runner does
# that before each unit, because a rebased unit can rename a migration this database already applied.
set -euo pipefail

N=${1:?usage: setup-lane.sh <lane number> [--fresh]}
FRESH=${2:-}
MAIN=$(cd "$(dirname "$0")/../.." && pwd)
ROOT=${LANES_ROOT:-$(dirname "$MAIN")/lanes}
TREE="$ROOT/lane$N"
PG="$ROOT/pg/lane$N"
PORT=$((5440 + N))
BRANCH=meta-whatsapp-connector
NODE_BIN=$(ls -d "$HOME"/.nvm/versions/node/v22*/bin 2>/dev/null | sort -V | tail -1)
[ -n "$NODE_BIN" ] || { echo "Node 22 is not installed under nvm (vitest's reporter needs it)" >&2; exit 1; }
export PATH="$NODE_BIN:$PATH"
export DATABASE_URL="postgresql://postgres@localhost:$PORT/bhendi_bazaar_ci"
unset MIGRATE_DATABASE_URL CREDENTIAL_KEYS
mkdir -p "$ROOT/pg"

git -C "$MAIN" fetch -q origin "$BRANCH"
if [ ! -d "$TREE" ]; then
  git -C "$MAIN" worktree add -q -B "lane-$N" "$TREE" "origin/$BRANCH"
elif [ "$FRESH" = "--fresh" ]; then
  if [ -n "$(git -C "$TREE" status --porcelain)" ] || [ -n "$(git -C "$TREE" log --oneline "origin/$BRANCH..HEAD")" ]; then
    echo "lane $N holds uncommitted or unpushed work; not resetting it" >&2
    exit 3
  fi
  git -C "$TREE" checkout -q -B "lane-$N" "origin/$BRANCH"
fi
git -C "$TREE" branch -q --set-upstream-to="origin/$BRANCH" "lane-$N"

if [ ! -d "$PG/base" ]; then
  initdb -D "$PG" -U postgres --auth=trust -E UTF8 --locale=C >/dev/null
fi
if ! pg_ctl -D "$PG" status >/dev/null 2>&1; then
  pg_ctl -D "$PG" -o "-p $PORT -k /tmp" -l "$PG/server.log" -w start >/dev/null
fi
if [ "$FRESH" = "--fresh" ]; then
  dropdb -h localhost -p "$PORT" -U postgres --if-exists bhendi_bazaar_ci
fi
psql -h localhost -p "$PORT" -U postgres -Atc "select 1 from pg_database where datname='bhendi_bazaar_ci'" postgres | grep -q 1 \
  || createdb -h localhost -p "$PORT" -U postgres bhendi_bazaar_ci

cd "$TREE"
LOCK=$(shasum package-lock.json | cut -d' ' -f1)
if [ "$(cat node_modules/.lane-lock 2>/dev/null)" != "$LOCK" ]; then
  npm ci --no-audit --no-fund --loglevel=error >/dev/null
  echo "$LOCK" > node_modules/.lane-lock
fi
npx prisma migrate deploy >/dev/null
npx prisma generate >/dev/null 2>&1

echo "lane $N ready: $TREE, $DATABASE_URL"
