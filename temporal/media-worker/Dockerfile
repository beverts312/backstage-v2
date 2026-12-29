# The media worker. Everything is built in here, so the host only needs Docker. Build
# from the repo root:
#
#   docker build . -f temporal/media-worker/Dockerfile
#
# Temporal's native module needs glibc, so don't switch this to Alpine.

FROM node:24-trixie-slim AS build
WORKDIR /repo
# Dockerfile.dockerignore keeps this to the manifests and the needed sources.
COPY . .
RUN --mount=type=cache,target=/root/.yarn/berry/cache \
    node .yarn/releases/yarn-*.cjs workspaces focus @internal/temporal-media-worker --production
RUN node temporal/media-worker/scripts/bundle.mjs

FROM node:24-trixie-slim
RUN apt-get update && \
    apt-get install -y --no-install-recommends ca-certificates \
      ffmpeg libheif-examples libimage-exiftool-perl && \
    rm -rf /var/lib/apt/lists/* && \
    install -d -o node -g node /work
ENV NODE_ENV=production WORK_DIR=/work
WORKDIR /app
COPY --from=build /repo/node_modules ./node_modules
COPY --from=build /repo/temporal/media-worker ./temporal/media-worker
USER node
CMD ["node", "--enable-source-maps", "temporal/media-worker/dist/index.js"]
