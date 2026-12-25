#!/bin/sh
set -e

echo "[catraca] Running migrations..."
node dist/server/db/migrate.js

if [ -f "dist/server/db/seed.js" ]; then
  echo "[catraca] Running idempotent seed..."
  node dist/server/db/seed.js
fi

echo "[catraca] Starting server..."
exec node dist/server/index.js
