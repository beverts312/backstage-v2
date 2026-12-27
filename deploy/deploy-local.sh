#!/usr/bin/env bash
# Builds this checkout as it is, including uncommitted changes, and restarts
# the production stack on this machine with it. Never touches git: pull or
# switch branches yourself first.
#
#   ./deploy/deploy-local.sh [--recreate]
#
# --recreate skips the build and only recreates the Backstage container from
# the current image, e.g. to pick up changes to .env or local/.
#
# The image gets a unique tag, which is saved as BACKSTAGE_IMAGE in .env once
# Backstage is ready. If it doesn't become ready, the previous image is
# restored. The old images are kept; remove them with `docker image rm`.
set -euo pipefail

deploy_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_dir="$(dirname "$deploy_dir")"
env_file="$deploy_dir/.env"
ready_url=http://127.0.0.1:7007/.backstage/health/v1/readiness
ready_timeout=180

log() { printf '\n==> %s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

recreate=false
for arg in "$@"; do
  case "$arg" in
    --recreate) recreate=true ;;
    *) die "unknown argument: $arg (usage: deploy-local.sh [--recreate])" ;;
  esac
done

# An exported BACKSTAGE_IMAGE would win over .env, and break the rollback.
unset BACKSTAGE_IMAGE

compose() {
  docker compose -f "$deploy_dir/docker-compose.prod.yml" \
    --env-file "$env_file" "$@"
}

wait_until_ready() {
  local deadline=$((SECONDS + ready_timeout))
  until curl -fsS -m 5 -o /dev/null "$ready_url" 2>/dev/null; do
    ((SECONDS < deadline)) || return 1
    sleep 3
  done
}

cd "$repo_dir"

[[ -f $env_file ]] || die "$env_file is missing; copy .env.example"
docker info >/dev/null 2>&1 || die "Docker isn't running"

if $recreate; then
  log "Recreating the Backstage container"
  if ! { compose up -d --force-recreate backstage && wait_until_ready; }; then
    compose logs --tail 50 backstage >&2 || true
    die "Backstage didn't become ready; production may be down"
  fi
  log "Backstage is running at http://localhost:7007"
  exit 0
fi

command -v node >/dev/null || die "node isn't on the PATH"

# The host build must use the same Node major version as the image.
image_node="$(sed -nE 's/^FROM node:([0-9]+).*/\1/p' packages/backend/Dockerfile)"
host_node="$(node -p 'process.versions.node.split(".")[0]')"
[[ $host_node == "$image_node" ]] ||
  die "Node $image_node is needed, to match the image; this is Node $host_node"

tag="$(git rev-parse --short HEAD)"
[[ -z $(git status --porcelain) ]] || tag="$tag-dirty"
image="backstage-v2:$tag-$(date +%Y%m%d%H%M%S)"

log "Building $image from $(git branch --show-current)"
yarn install --immutable
yarn tsc
yarn build:backend
docker build . -f packages/backend/Dockerfile --tag "$image"

log "Restarting with $image"
if ! { BACKSTAGE_IMAGE="$image" compose up -d && wait_until_ready; }; then
  compose logs --tail 50 backstage >&2 || true
  log "$image didn't become ready; restoring the previous image" >&2
  compose up -d || die "the rollback failed; production may be down"
  wait_until_ready || die "the previous image isn't ready either; production may be down"
  die "$image wasn't deployed; the previous image is running again"
fi

# Pin the new image, so that a later `docker compose up` keeps it.
if grep -q '^BACKSTAGE_IMAGE=' "$env_file"; then
  sed -i '' "s|^BACKSTAGE_IMAGE=.*|BACKSTAGE_IMAGE=$image|" "$env_file"
else
  printf '\nBACKSTAGE_IMAGE=%s\n' "$image" >>"$env_file"
fi

log "$image is running at http://localhost:7007"
