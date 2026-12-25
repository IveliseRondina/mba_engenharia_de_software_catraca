#!/usr/bin/env bash
set -euo pipefail

echo "[catraca] Stopping services..."
docker compose down --remove-orphans
echo "[catraca] All containers stopped."
