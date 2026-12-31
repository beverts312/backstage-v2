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
# restored. The newest images are kept, and older ones that this script built are
# removed. It doesn't start if Docker has too little free space, as a full disk
# also stops the databases.
#
# The log goes away with the container, so its audit events are saved in logs/ first.
set -euo pipefail

deploy_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_dir="$(dirname "$deploy_dir")"
env_file="$deploy_dir/.env"
ready_url=http://127.0.0.1:7007/.backstage/health/v1/readiness
ready_timeout=180
min_free_gb=10
keep_images=3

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

# Writes the audit events of a container to a file, if it has any.
save_audit_events() {
  local container="$1" file="$2"
  (
    # They have personal data in them.
    umask 077
    mkdir -p "$(dirname "$file")"
    # grep fails if there are none, which is fine.
    docker logs "$container" 2>&1 |
      { grep -a '"isAuditEvent":true' || [[ $? -eq 1 ]]; } >"$file"
  ) || { rm -f "$file"; return 1; }
  [[ -s $file ]] || rm -f "$file"
}

# Stops Backstage first, so that nothing is missed. Starts it again if they can't be saved.
stop_and_save_audit_events() {
  local container
  container="$(compose ps -aq backstage)"
  [[ -n $container ]] || return 0
  compose stop backstage
  if ! save_audit_events "$container" \
    "$deploy_dir/logs/audit-$(date +%Y%m%d-%H%M%S).jsonl"; then
    compose start backstage || true
    die "the audit events couldn't be saved, so nothing was changed"
  fi
}

# Docker can have a disk of its own, so this asks from within a container.
check_free_space() {
  local free_kb
  free_kb="$(compose exec -T postgres df -Pk / 2>/dev/null |
    awk 'NR == 2 { print $4 }')" || true
  if [[ ! $free_kb =~ ^[0-9]+$ ]]; then
    log "Postgres isn't running, so the free space of Docker isn't checked"
    return
  fi
  ((free_kb >= min_free_gb * 1024 * 1024)) ||
    die "Docker only has $((free_kb / 1024 / 1024)) GB free, and $min_free_gb GB are needed. See what uses it with \`docker system df\`; \`docker builder prune\` removes the build cache"
}

# Removes all but the newest images with a tag from this script, and never the
# ones given. Docker itself refuses to remove one that a container uses.
remove_old_images() {
  local kept=0 ref
  while read -r _ ref; do
    kept=$((kept + 1))
    if ((kept <= keep_images)) || [[ $ref == "$1" || $ref == "$2" ]]; then
      continue
    fi
    docker image rm "$ref" >/dev/null || log "Couldn't remove $ref"
  done < <(docker image ls backstage-v2 --format '{{.Repository}}:{{.Tag}}' |
    sed -nE 's/^(.*-([0-9]{14}))$/\2 \1/p' | sort -r)
}

cd "$repo_dir"

[[ -f $env_file ]] || die "$env_file is missing; copy .env.example"
docker info >/dev/null 2>&1 || die "Docker isn't running"

if $recreate; then
  log "Recreating the Backstage container"
  stop_and_save_audit_events
  if ! { compose up -d --force-recreate backstage && wait_until_ready; }; then
    compose logs --tail 50 backstage >&2 || true
    die "Backstage didn't become ready; production may be down"
  fi
  log "Backstage is running at http://localhost:7007"
  exit 0
fi

check_free_space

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
stop_and_save_audit_events
if ! { BACKSTAGE_IMAGE="$image" compose up -d && wait_until_ready; }; then
  compose logs --tail 50 backstage >&2 || true
  log "$image didn't become ready; restoring the previous image" >&2
  compose up -d || die "the rollback failed; production may be down"
  wait_until_ready || die "the previous image isn't ready either; production may be down"
  die "$image wasn't deployed; the previous image is running again"
fi

previous="$(sed -n 's/^BACKSTAGE_IMAGE=//p' "$env_file")"

# Pin the new image, so that a later `docker compose up` keeps it.
if grep -q '^BACKSTAGE_IMAGE=' "$env_file"; then
  sed -i '' "s|^BACKSTAGE_IMAGE=.*|BACKSTAGE_IMAGE=$image|" "$env_file"
else
  printf '\nBACKSTAGE_IMAGE=%s\n' "$image" >>"$env_file"
fi

remove_old_images "$image" "$previous"

log "$image is running at http://localhost:7007"
