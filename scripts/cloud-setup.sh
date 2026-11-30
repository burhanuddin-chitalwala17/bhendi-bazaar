#!/usr/bin/env bash
# Cloud build sessions start ready (ADR-0085): dependencies, the Prisma client, and the disposable
# bhendi_bazaar_ci database the integration suite runs against. Idempotent; run from the repo root.
set -e
cd "$(dirname "$0")/.."
LOCAL_DB=postgresql://postgres:postgres@localhost:5432/bhendi_bazaar_ci
service postgresql start || pg_ctlcluster 16 main start
su postgres -c "psql -qc \"ALTER USER postgres PASSWORD 'postgres'\""
su postgres -c "psql -tAc \"SELECT 1 FROM pg_database WHERE datname='bhendi_bazaar_ci'\"" | grep -q 1 \
  || su postgres -c "createdb bhendi_bazaar_ci"
# A setup script cannot read the environment's variables, and postinstall's `prisma generate` needs a URL.
DATABASE_URL=$LOCAL_DB npm ci --no-audit --no-fund
DATABASE_URL=$LOCAL_DB npx prisma migrate deploy
