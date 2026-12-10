# syntax=docker/dockerfile:1
# One image for the bot. better-sqlite3 is compiled for Linux here, separately
# from the Windows build in your local node_modules (SPEC §14.1).

FROM node:24-bookworm-slim AS base
WORKDIR /app
RUN corepack enable
# Build tools are only used if no prebuilt better-sqlite3 binary matches.
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

FROM base AS build
RUN pnpm install --frozen-lockfile
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN pnpm build

FROM base AS prod-deps
RUN pnpm install --frozen-lockfile --prod

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
RUN mkdir -p /app/data /app/backups && chown -R node:node /app/data /app/backups
USER node
CMD ["node", "dist/index.js"]
