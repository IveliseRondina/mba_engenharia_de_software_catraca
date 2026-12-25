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

function futureIso(daysAhead = 30): string {
  return new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000).toISOString();
}

function pastIso(daysAgo = 1): string {
  return new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000).toISOString();
}

describe('F02 — Gestão de Eventos e Vitrine Pública', () => {
  let db: Pool;
  let app: FastifyInstance;
  let orgACookie: string;
  let orgBCookie: string;
  let partCookie: string;

  beforeAll(async () => {
    db = createPool(testDbUrl);
    await runMigrations(db);
    await runSeed(db);
    app = await buildApp({ db });

    const loginA = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: SEED_USERS[0].email, password: SEED_USERS[0].password }
    });
    orgACookie = extractCookie(loginA.headers['set-cookie']);

    const loginB = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: SEED_USERS[1].email, password: SEED_USERS[1].password }
    });
    orgBCookie = extractCookie(loginB.headers['set-cookie']);

    const loginP = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: SEED_USERS[2].email, password: SEED_USERS[2].password }
    });
    partCookie = extractCookie(loginP.headers['set-cookie']);
  });

  afterAll(async () => {
    await app.close();
    await db.end();
  });

  it('AC-F02-01 (R01): rejeita data no passado, lotação < 1 e preço <= 0', async () => {
    const pastRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Evento Passado',
        startsAt: pastIso(1),
        location: 'Bar',
        capacity: 10,
        priceCents: 5000
      }
    });
    expect(pastRes.statusCode).toBe(422);

    const zeroCapRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Zero Cap',
        startsAt: futureIso(10),
        location: 'Bar',
        capacity: 0,
        priceCents: 5000
      }
    });
    expect(zeroCapRes.statusCode).toBe(422);

    const zeroPriceRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Zero Price',
        startsAt: futureIso(10),
        location: 'Bar',
        capacity: 10,
        priceCents: 0
      }
    });
    expect(zeroPriceRes.statusCode).toBe(422);
  });

  it('AC-F02-02 & AC-F02-03 & AC-F02-04 (R02, R03, R04, R05): rascunho fora da vitrine, publicado aparece, edição funciona', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Jazz no Porão F02',
        startsAt: futureIso(30),
        location: 'Porão Central',
        capacity: 2,
        priceCents: 10000
      }
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json();
    expect(created.status).toBe('draft');

    const pubBefore = await app.inject({ method: 'GET', url: '/api/events' });
    expect(pubBefore.json().some((e: { id: string }) => e.id === created.id)).toBe(false);

    const pubRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${created.id}/publish`,
      headers: { cookie: orgACookie }
    });
    expect(pubRes.statusCode).toBe(200);
    expect(pubRes.json().status).toBe('published');

    const pubAfter = await app.inject({ method: 'GET', url: '/api/events' });
    const found = pubAfter.json().find((e: { id: string }) => e.id === created.id);
    expect(found).toBeDefined();
    expect(found.availableSeats).toBe(2);
    expect(found.priceCents).toBe(10000);

    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/api/organizer/events/${created.id}`,
      headers: { cookie: orgACookie },
      payload: { capacity: 5, priceCents: 15000 }
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().capacity).toBe(5);
    expect(patchRes.json().priceCents).toBe(15000);
  });

  it('XF-01 (R13): Organizador B, Participante e visitante não veem nem acessam evento de Organizador A', async () => {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: {
        name: 'Show Privado Org A',
        startsAt: futureIso(20),
        location: 'Sala A',
        capacity: 10,
        priceCents: 5000
      }
    });
    const eventId = createRes.json().id;

    const listB = await app.inject({
      method: 'GET',
      url: '/api/organizer/events',
      headers: { cookie: orgBCookie }
    });
    expect(listB.statusCode).toBe(200);
    expect(listB.json().some((e: { id: string }) => e.id === eventId)).toBe(false);

    const getB = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${eventId}`,
      headers: { cookie: orgBCookie }
    });
    expect(getB.statusCode).toBe(403);
    expect(getB.body).not.toContain('Show Privado Org A');

    const getP = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${eventId}`,
      headers: { cookie: partCookie }
    });
    expect(getP.statusCode).toBe(403);

    const getAnon = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${eventId}`
    });
    expect(getAnon.statusCode).toBe(401);
  });
});
