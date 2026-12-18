#!/usr/bin/env bash
set -euo pipefail
COMPOSE_FILE=${1:?path to postgres.compose.yml required}
ENV_FILE=${2:?path to postgres.env required}
for attempt in $(seq 1 30); do
  if docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d --wait; then
    exit 0
  fi
  sleep 2
done
printf 'PostgreSQL Docker container did not become healthy. Check Docker and its logs.\n' >&2
exit 1
