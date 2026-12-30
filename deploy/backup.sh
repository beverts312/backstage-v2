#!/usr/bin/env bash
# Saves all databases of the production stack on this machine to one file,
# while it runs. See docs/deployment.md.
#
#   ./deploy/backup.sh <folder>
set -euo pipefail

deploy_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

die() { printf 'error: %s\n' "$*" >&2; exit 1; }

[[ $# -eq 1 ]] || die "usage: backup.sh <folder>"

compose() {
  docker compose -f "$deploy_dir/docker-compose.prod.yml" \
    --env-file "$deploy_dir/.env" "$@"
}

# It has personal data in it.
umask 077
mkdir -p "$1"
file="$1/backstage-$(date +%Y%m%d-%H%M%S).sql.gz"
# Only a complete one gets the name.
trap 'rm -f "$file.part"' EXIT
compose exec -T postgres pg_dumpall -U backstage --clean --if-exists |
  gzip >"$file.part"
mv "$file.part" "$file"
printf '%s\n' "$file"
