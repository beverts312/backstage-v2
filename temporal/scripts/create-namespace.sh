#!/bin/sh
# Creates the default namespace. Safe to run on every start.
set -eu

for _ in $(seq 1 30); do
  temporal operator namespace describe -n default >/dev/null 2>&1 ||
    temporal operator namespace create -n default --retention 30d || true
  # A new namespace takes a few seconds to work, so wait until it does.
  if temporal workflow list -n default --limit 1 >/dev/null 2>&1; then
    exit 0
  fi
  sleep 2
done
echo 'Could not create the default namespace' >&2
exit 1
