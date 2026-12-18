#!/usr/bin/env bash
set -euo pipefail

DEPLOY_PATH=${1:?deploy path required}
RELEASE_ID=${2:?release id required}
RELEASE="$DEPLOY_PATH/releases/$RELEASE_ID"
CURRENT="$DEPLOY_PATH/current"
PREVIOUS=""
if [[ -L "$CURRENT" ]]; then PREVIOUS=$(readlink -f "$CURRENT"); fi

mkdir -p "$DEPLOY_PATH/shared/uploads/private" "$DEPLOY_PATH/shared/uploads/public"
ln -sfn "$DEPLOY_PATH/shared/backend.env" "$RELEASE/backend/.env"
ln -sfn "$DEPLOY_PATH/shared/uploads" "$RELEASE/backend/uploads"

# Use a system-wide Node.js binary available to non-interactive SSH and systemd.
NODE_BIN=$(command -v node || true)
if [[ -z "$NODE_BIN" ]]; then
  printf 'Node.js was not found in PATH for the SSH deploy account. Install Node.js 20+ system-wide and ensure `node` is available to both SSH and systemd.\n' >&2
  exit 127
fi

# Ensure the persistent Docker database is running and healthy before migrations.
bash "$RELEASE/ops/start-postgres.sh" \
  "$RELEASE/ops/postgres.compose.yml" \
  "$DEPLOY_PATH/shared/postgres.env"

# Apply schema changes before switching the live release.
(cd "$RELEASE/backend" && "$NODE_BIN" src/migrate.js)

rollback() {
  status=$?
  if [[ $status -ne 0 && -n "$PREVIOUS" ]]; then
    ln -sfn "$PREVIOUS" "$DEPLOY_PATH/current.rollback"
    mv -Tf "$DEPLOY_PATH/current.rollback" "$CURRENT"
    sudo systemctl restart code-collective-api.service || true
  fi
  exit "$status"
}
trap rollback EXIT

ln -sfn "$RELEASE" "$DEPLOY_PATH/current.next"
mv -Tf "$DEPLOY_PATH/current.next" "$CURRENT"
sudo systemctl restart code-collective-api.service

for attempt in $(seq 1 20); do
  if curl --fail --silent http://127.0.0.1:3000/api/health >/dev/null; then
    trap - EXIT
    exit 0
  fi
  sleep 2
done
printf 'API health check did not pass after deployment.\n' >&2
exit 1
