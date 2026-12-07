# syntax=docker/dockerfile:1.10
# The website's image (docs/OPERATIONS.md, Deploy). Built per environment and natively on arm64:
# sharp's binary is traced for the building platform. The database URL is a secret, never a layer.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
# `postinstall` runs `prisma generate`, and prisma.config.ts refuses to load without a URL.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
RUN npm ci --no-audit --no-fund
COPY . .
ARG NEXT_PUBLIC_APP_URL
ARG R2_PUBLIC_BASE_URL
ARG BLOCK_CRAWLERS
ENV NEXT_TELEMETRY_DISABLED=1
RUN --mount=type=secret,id=database_url,env=DATABASE_URL npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
# `/api/health?deep=1` reports it; Vercel supplied its own (server/shared/deployment.ts).
ARG APP_COMMIT=dev
ENV APP_COMMIT=$APP_COMMIT
USER node
EXPOSE 3000
CMD ["node", "server.js"]
