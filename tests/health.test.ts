import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { buildApp } from '../src/server/app.js';
import { createPool } from '../src/server/db/pool.js';
import { runMigrations } from '../src/server/db/migrate.js';

const testDbUrl =
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL ??
  'postgres://catraca:catraca@localhost:5432/catraca_test';

describe('Harness health check', () => {
  let db: Pool;
  let app: FastifyInstance;

  beforeAll(async () => {
    db = createPool(testDbUrl);
    await runMigrations(db);
    app = await buildApp({ db });
  });

  afterAll(async () => {
    await app.close();
    await db.end();
  });

  it('GET /health returns 200 ok', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
  });
});
