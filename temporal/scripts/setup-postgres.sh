#!/bin/sh
# Creates or upgrades Temporal's databases. Safe to run on every start.
set -eu

for db in temporal temporal_visibility; do
  case "$db" in
    temporal) schema=temporal ;;
    *) schema=visibility ;;
  esac
  sql() {
    temporal-sql-tool --plugin postgres12 --ep "$POSTGRES_SEEDS" \
      -p "$DB_PORT" -u "$POSTGRES_USER" --db "$db" "$@"
  }
  sql create
  sql setup-schema -v 0.0
  sql update-schema -d "/etc/temporal/schema/postgresql/v12/$schema/versioned"
done
