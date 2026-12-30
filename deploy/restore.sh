#!/usr/bin/env bash
# Replaces ALL databases of the production stack on this machine with those in
# a file of backup.sh. Stops Backstage in the meantime. See docs/deployment.md.
#
#   ./deploy/restore.sh <file>
set -euo pipefail

deploy_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

die() { printf 'error: %s\n' "$*" >&2; exit 1; }

[[ $# -eq 1 ]] || die "usage: restore.sh <file>"
file="$1"
[[ -f $file ]] || die "$file doesn't exist"
# The last line of a complete one, before anything is dropped.
last_lines="$(gzip -dc "$file" | tail -n 5)" || die "$file can't be read"
[[ $last_lines == *'PostgreSQL database cluster dump complete'* ]] ||
  die "$file isn't a complete backup"

compose() {
  docker compose -f "$deploy_dir/docker-compose.prod.yml" \
    --env-file "$deploy_dir/.env" "$@"
}

printf 'This replaces all databases of Backstage. Type "restore" to go on: '
read -r answer
[[ $answer == restore ]] || die "nothing was changed"

compose up -d --wait postgres
compose stop backstage
# The user it runs as is in use, so it can't be dropped or made again, and the
# password stays the one in .env. All other errors stop it.
if ! gzip -dc "$file" |
  grep -vE '^(DROP ROLE IF EXISTS|CREATE ROLE|ALTER ROLE) backstage( |;)' |
  compose exec -T postgres psql -U backstage -d postgres -q -o /dev/null \
    -v ON_ERROR_STOP=1; then
  die "it failed, and Backstage is stopped; run this again with a good backup"
fi
compose start backstage
printf 'Restored %s. Backstage is starting.\n' "$file"
