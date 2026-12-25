#!/usr/bin/env bash
set -euo pipefail

STARTED_HERE=0
if ! docker compose ps --status running --services 2>/dev/null | grep -q '^app$'; then
  echo "[catraca] Environment not running; starting for gates..."
  docker compose up -d --build --wait
  STARTED_HERE=1
fi

cleanup() {
  if [ "$STARTED_HERE" -eq 1 ]; then
    echo "[catraca] Cleaning up temporary environment..."
    docker compose down --remove-orphans
  fi
}
trap cleanup EXIT

echo "[catraca] Ensuring test database exists..."
docker compose exec -T db psql -U catraca -d postgres -tc "SELECT 1 FROM pg_database WHERE datname = 'catraca_test'" | grep -q 1 || \
  docker compose exec -T db psql -U catraca -d postgres -c "CREATE DATABASE catraca_test;"

echo "[catraca] Running typecheck and automated tests..."
docker compose exec -T app npm run gates:internal
echo "[catraca] All gates passed!"
