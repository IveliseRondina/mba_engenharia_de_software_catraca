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

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

describe('F03 — Motor de Compras, Gateway Simulado, Concorrência e Meus Ingressos', () => {
  let db: Pool;
  let app: FastifyInstance;
  let orgACookie: string;
  let partCookie: string;

  beforeAll(async () => {
    db = createPool(testDbUrl);
    await runMigrations(db);
    await runSeed(db);
    app = await buildApp({ db, gatewayDelayScale: 0.02 });

    const loginA = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: SEED_USERS[0].email, password: SEED_USERS[0].password }
    });
    orgACookie = extractCookie(loginA.headers['set-cookie']);

    const reg = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        name: 'Comprador F03',
        email: `buyer_f03_${Date.now()}@example.com`,
        password: 'password123'
      }
    });
    partCookie = extractCookie(reg.headers['set-cookie']);
  });

  afterAll(async () => {
    await app.close();
    await db.end();
  });

  async function createPublishedEvent(name: string, capacity: number, priceCents: number): Promise<string> {
    const c = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgACookie },
      payload: { name, startsAt: futureIso(20), location: 'Local F03', capacity, priceCents }
    });
    const id = c.json().id as string;
    await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${id}/publish`,
      headers: { cookie: orgACookie }
    });
    return id;
  }

  it('AC-F03-01 & XF-02 (R06, R08, R09): compra nasce pending, confirma com 0001 e aparece em Meus ingressos', async () => {
    const eventId = await createPublishedEvent('Show 0001', 2, 10000);

    const buy = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' }
    });
    expect(buy.statusCode).toBe(202);
    const { ticketId, code, status } = buy.json();
    expect(status).toBe('pending');
    expect(code).toHaveLength(8);

    const meBefore = await app.inject({
      method: 'GET',
      url: '/api/me/tickets',
      headers: { cookie: partCookie }
    });
    const tBefore = meBefore.json().find((t: { ticketId: string }) => t.ticketId === ticketId);
    expect(tBefore.status).toBe('pending');
    expect(tBefore.code).toBe(code);

    await sleep(300);

    const meAfter = await app.inject({
      method: 'GET',
      url: '/api/me/tickets',
      headers: { cookie: partCookie }
    });
    const tAfter = meAfter.json().find((t: { ticketId: string }) => t.ticketId === ticketId);
    expect(tAfter.status).toBe('confirmed');
  });

  it('AC-F03-01 & AC-F03-02 (R05, R06, R08): recusa com 0004 ocupa vaga enquanto pending e libera após declined', async () => {
    const eventId = await createPublishedEvent('Show 0004', 1, 10000);

    const buy1 = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000004' }
    });
    expect(buy1.statusCode).toBe(202);

    // Enquanto pending, vaga está ocupada -> próxima compra recebe 409 sold_out
    const buy2 = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' }
    });
    expect(buy2.statusCode).toBe(409);
    expect(buy2.json()).toEqual({ error: 'sold_out' });

    // 40s * 0.02 = 800ms -> esperar 1000ms
    await sleep(1000);

    const evtAfter = await app.inject({ method: 'GET', url: `/api/events/${eventId}` });
    expect(evtAfter.json().availableSeats).toBe(1);
  });

  it('AC-F03-02 & XF-03 (R07, R03): 30 compras simultâneas em lotação 5 -> 5x 202 e 25x 409 + bloqueia redução de lotação', async () => {
    const eventId = await createPublishedEvent('Show Concorrência F03', 5, 10000);

    const responses = await Promise.all(
      Array.from({ length: 30 }, () =>
        app.inject({
          method: 'POST',
          url: `/api/events/${eventId}/purchases`,
          headers: { cookie: partCookie },
          payload: { cardNumber: '4000000000000001' }
        })
      )
    );

    const okCount = responses.filter((r) => r.statusCode === 202).length;
    const soldOutCount = responses.filter((r) => r.statusCode === 409).length;
    expect(okCount).toBe(5);
    expect(soldOutCount).toBe(25);

    // Tentar reduzir lotação para 4 deve ser rejeitado (R03 / XF-03)
    const reduceRes = await app.inject({
      method: 'PATCH',
      url: `/api/organizer/events/${eventId}`,
      headers: { cookie: orgACookie },
      payload: { capacity: 4 }
    });
    expect(reduceRes.statusCode).toBe(422);
    expect(reduceRes.json().error).toBe('capacity_below_occupied');
  });

  it('AC-F03-03 (R03, R06): rejeita cartão inválido com 422 e preserva snapshot de preço por compra', async () => {
    const eventId = await createPublishedEvent('Show Preço F03', 3, 10000);

    const badCard = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '123' }
    });
    expect(badCard.statusCode).toBe(422);

    const buy1 = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' }
    });
    expect(buy1.statusCode).toBe(202);

    await app.inject({
      method: 'PATCH',
      url: `/api/organizer/events/${eventId}`,
      headers: { cookie: orgACookie },
      payload: { priceCents: 15000 }
    });

    const buy2 = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' }
    });
    expect(buy2.statusCode).toBe(202);

    const me = await app.inject({
      method: 'GET',
      url: '/api/me/tickets',
      headers: { cookie: partCookie }
    });
    const t1 = me.json().find((t: { ticketId: string }) => t.ticketId === buy1.json().ticketId);
    const t2 = me.json().find((t: { ticketId: string }) => t.ticketId === buy2.json().ticketId);
    expect(t1.priceCents).toBe(10000);
    expect(t2.priceCents).toBe(15000);
  });
});
