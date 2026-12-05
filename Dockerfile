# Kiran DMS — Railway deployment.
#
# Deployable unit: apps/web (Next.js 16, workspace package "@kiran/web").
# Railway detects this Dockerfile at the repo root and builds it; the runner
# starts the Next.js standalone server (node apps/web/server.js), which honours the injected PORT.
#
# Stack: Node 22 (repo "engines": { "node": ">=22" }), pnpm 10.33.4 via corepack.
# Local equivalent: pnpm --filter @kiran/web build  &&  pnpm --filter @kiran/web start

# syntax=docker/dockerfile:1
FROM node:22-slim AS base
WORKDIR /app
ENV PNPM_HOME=/pnpm
ENV PATH=/pnpm/bin:$PATH
RUN corepack enable && corepack prepare pnpm@10.33.4 --activate

# Every workspace manifest must exist before the frozen install. With only the root
# manifest, pnpm installs no workspace package and the app build dies with
# "cross-env: not found" (the 2026-11-21 build failures).
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json ./apps/web/
COPY packages/import/package.json ./packages/import/
COPY packages/shared/package.json ./packages/shared/
RUN pnpm install --frozen-lockfile

FROM base AS builder
ENV NODE_ENV=production
# NEXT_PUBLIC_* are inlined into the client bundle at build time. Railway passes the
# service variables to the build as build arguments; ARG is what receives them, so a
# build without these two produces a bundle that believes Supabase is unconfigured.
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL
ENV NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY
COPY . .
RUN pnpm --filter @kiran/web run build

# Runner: a bare node image running the Next.js standalone server (output: "standalone" in
# apps/web/next.config.ts, ported from kiran-railway). No pnpm and no node_modules are needed at
# runtime; the standalone trace carries what the server uses. In this pnpm workspace the server
# entry is apps/web/server.js. Railway injects PORT at runtime; HOSTNAME must be 0.0.0.0.
FROM node:22-slim AS runner
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
WORKDIR /app
COPY --from=builder /app/apps/web/.next/standalone ./
COPY --from=builder /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder /app/apps/web/public ./apps/web/public
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
