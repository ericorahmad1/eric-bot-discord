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
# Music (SPEC §10): a static ffmpeg build (with the Opus encoder; ~140 MB instead of
# ~600 MB from apt) and the standalone yt-dlp, which bundles Python. yt-dlp runs
# YouTube's JavaScript with this image's Node. The folder belongs to the bot user so
# the daily `yt-dlp -U` can replace the binary. Both are x86-64 builds.
COPY --from=mwader/static-ffmpeg:8.0 /ffmpeg /usr/local/bin/ffmpeg
ADD --chown=node:node --chmod=755 https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux /opt/yt-dlp/yt-dlp
RUN chown node:node /opt/yt-dlp
ENV PATH=/opt/yt-dlp:$PATH
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
RUN mkdir -p /app/data /app/backups && chown -R node:node /app/data /app/backups
USER node
CMD ["node", "dist/index.js"]
