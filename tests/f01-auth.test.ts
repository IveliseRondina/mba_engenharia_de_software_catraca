import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { buildApp } from '../src/server/app.js';
import { createPool } from '../src/server/db/pool.js';
import { runMigrations } from '../src/server/db/migrate.js';
import { runSeed, SEED_USERS } from '../src/server/db/seed.js';

const testDbUrl =
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL ??
  'postgres://catraca:catraca@localhost:5432/catraca_test';

function extractCookie(setCookieHeader: string | string[] | undefined): string {
  if (!setCookieHeader) return '';
  const first = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  return first.split(';')[0];
}

describe('F01 — Identidade, Autenticação e Controle de Acesso', () => {
  let db: Pool;
  let app: FastifyInstance;

  beforeAll(async () => {
    db = createPool(testDbUrl);
    await runMigrations(db);
    await runSeed(db);
    app = await buildApp({ db });
  });

  afterAll(async () => {
    await app.close();
    await db.end();
  });

  it('AC-F01-02: seed é idempotente e cria 2 organizadores e 1 participante', async () => {
    await expect(runSeed(db)).resolves.toBeUndefined();
    for (const u of SEED_USERS) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email: u.email, password: u.password }
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().user.role).toBe(u.role);
    }
  });

  it('AC-F01-01: participante cadastra, acessa /me, faz logout e login novamente', async () => {
    const uniqueEmail = `part_${Date.now()}@example.com`;
    const reg = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { name: 'Ana Teste', email: uniqueEmail, password: 'password123' }
    });
    expect(reg.statusCode).toBe(201);
    const cookie = extractCookie(reg.headers['set-cookie']);
    expect(cookie).toContain('catraca_session=');

    const me1 = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie }
    });
    expect(me1.statusCode).toBe(200);
    expect(me1.json().user.email).toBe(uniqueEmail);
    expect(me1.json().user.role).toBe('participant');

    const logout = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie }
    });
    expect(logout.statusCode).toBe(200);

    const login = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: uniqueEmail, password: 'password123' }
    });
    expect(login.statusCode).toBe(200);
    expect(login.json().user.email).toBe(uniqueEmail);
  });

  it('AC-F01-03 (R13): visitante e participante são bloqueados na área de organizador', async () => {
    const anonRes = await app.inject({ method: 'GET', url: '/api/organizer/events' });
    expect(anonRes.statusCode).toBe(401);

    const partLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: SEED_USERS[2].email, password: SEED_USERS[2].password }
    });
    const partCookie = extractCookie(partLogin.headers['set-cookie']);
    const partRes = await app.inject({
      method: 'GET',
      url: '/api/organizer/events',
      headers: { cookie: partCookie }
    });
    expect(partRes.statusCode).toBe(403);

    const orgLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: SEED_USERS[0].email, password: SEED_USERS[0].password }
    });
    const orgCookie = extractCookie(orgLogin.headers['set-cookie']);
    const orgRes = await app.inject({
      method: 'GET',
      url: '/api/organizer/events',
      headers: { cookie: orgCookie }
    });
    expect(orgRes.statusCode).toBe(200);
  });
});
