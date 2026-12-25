#!/usr/bin/env bash
set -euo pipefail

echo "[catraca] Starting services..."
docker compose up -d --build --wait

echo "[catraca] Verifying health endpoint..."
for i in $(seq 1 30); do
  if curl -fsS http://localhost:3000/health >/dev/null 2>&1; then
    echo "[catraca] Ready at http://localhost:3000"
    exit 0
  fi
  sleep 1
done

echo "[catraca] Health check failed" >&2
docker compose logs app
exit 1
