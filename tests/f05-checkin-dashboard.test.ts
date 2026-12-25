import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { buildApp } from '../src/server/app.js';
import { createPool } from '../src/server/db/pool.js';
import { runMigrations } from '../src/server/db/migrate.js';
import { runSeed, SEED_USERS } from '../src/server/db/seed.js';
import { purchaseTicket } from '../src/server/services/purchaseService.js';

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

describe('F05 — Check-in e Painel do Organizador', () => {
  let db: Pool;
  let app: FastifyInstance;
  let orgACookie: string;
  let orgBCookie: string;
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

    const loginB = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: SEED_USERS[1].email, password: SEED_USERS[1].password }
    });
    orgBCookie = extractCookie(loginB.headers['set-cookie']);

    const reg = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        name: 'Participante F05',
        email: `buyer_f05_${Date.now()}@example.com`,
        password: 'password123'
      }
    });
    partCookie = extractCookie(reg.headers['set-cookie']);
  });

  afterAll(async () => {
    await app.close();
    await db.end();
  });

  async function createPublishedEvent(
    cookie: string,
    name: string,
    capacity: number,
    priceCents: number
  ): Promise<string> {
    const c = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie },
      payload: { name, startsAt: futureIso(20), location: 'Local F05', capacity, priceCents }
    });
    expect(c.statusCode).toBe(201);
    const id = c.json().id as string;
    const pub = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${id}/publish`,
      headers: { cookie }
    });
    expect(pub.statusCode).toBe(200);
    return id;
  }

  it('C-F05-01 (R10 / XF-08): valida todos os 5 casos de check-in na precedência exata', async () => {
    const event1 = await createPublishedEvent(orgACookie, 'Evento Checkin E1', 5, 10000);
    const event2 = await createPublishedEvent(orgACookie, 'Evento Checkin E2', 5, 10000);

    // Ingresso confirmado no E2 (para testar código de outro evento)
    const buyE2 = await app.inject({
      method: 'POST',
      url: `/api/events/${event2}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' }
    });
    expect(buyE2.statusCode).toBe(202);
    const codeE2 = buyE2.json().code as string;

    // Ingresso confirmado no E1
    const buyConfirmed = await app.inject({
      method: 'POST',
      url: `/api/events/${event1}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' }
    });
    expect(buyConfirmed.statusCode).toBe(202);
    const codeConfirmed = buyConfirmed.json().code as string;

    // Ingresso recusado (0004: pending por 800ms -> depois declined)
    const buyDeclined = await app.inject({
      method: 'POST',
      url: `/api/events/${event1}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000004' }
    });
    expect(buyDeclined.statusCode).toBe(202);
    const codeDeclined = buyDeclined.json().code as string;

    // Enquanto buyDeclined está pending -> "Ingresso não confirmado"
    const resPending = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${event1}/check-in`,
      headers: { cookie: orgACookie },
      payload: { code: codeDeclined }
    });
    expect(resPending.statusCode).toBe(200);
    expect(resPending.json()).toEqual({ ok: false, message: 'Ingresso não confirmado' });

    // Aguardar gateway finalizar 0001 (60ms) e 0004 (800ms)
    await sleep(1000);

    // 1a. Código inexistente -> "Ingresso inválido para este evento"
    const resInvalid = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${event1}/check-in`,
      headers: { cookie: orgACookie },
      payload: { code: 'ZZZZZZZZ' }
    });
    expect(resInvalid.statusCode).toBe(200);
    expect(resInvalid.json()).toEqual({
      ok: false,
      message: 'Ingresso inválido para este evento'
    });

    // 1b. Código válido de OUTRO evento (E2) -> "Ingresso inválido para este evento"
    const resOtherEvent = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${event1}/check-in`,
      headers: { cookie: orgACookie },
      payload: { code: codeE2 }
    });
    expect(resOtherEvent.statusCode).toBe(200);
    expect(resOtherEvent.json()).toEqual({
      ok: false,
      message: 'Ingresso inválido para este evento'
    });

    // 3. Ingresso declined -> "Ingresso não confirmado"
    const resDeclined = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${event1}/check-in`,
      headers: { cookie: orgACookie },
      payload: { code: codeDeclined }
    });
    expect(resDeclined.statusCode).toBe(200);
    expect(resDeclined.json()).toEqual({ ok: false, message: 'Ingresso não confirmado' });

    // 5. Ingresso confirmed (1ª vez, testando normalização lowercase + espaços) -> "Entrada liberada"
    const resFirst = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${event1}/check-in`,
      headers: { cookie: orgACookie },
      payload: { code: `  ${codeConfirmed.toLowerCase()}  ` }
    });
    expect(resFirst.statusCode).toBe(200);
    expect(resFirst.json()).toEqual({ ok: true, message: 'Entrada liberada' });

    // 4. Ingresso confirmed (2ª vez) -> "Ingresso já utilizado"
    const resSecond = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${event1}/check-in`,
      headers: { cookie: orgACookie },
      payload: { code: codeConfirmed }
    });
    expect(resSecond.statusCode).toBe(200);
    expect(resSecond.json()).toEqual({ ok: false, message: 'Ingresso já utilizado' });

    // 2. Evento cancelado: simular cancelamento no banco (evento cancelled + tickets refunded)
    await db.query(`UPDATE events SET status = 'cancelled', updated_at = NOW() WHERE id = $1`, [
      event1
    ]);
    await db.query(
      `UPDATE tickets SET status = 'refunded', updated_at = NOW() WHERE event_id = $1 AND status = 'confirmed'`,
      [event1]
    );

    // Código do evento cancelado deve retornar "Evento cancelado" (precedência 2 > 3/4)
    const resCancelled = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${event1}/check-in`,
      headers: { cookie: orgACookie },
      payload: { code: codeConfirmed }
    });
    expect(resCancelled.statusCode).toBe(200);
    expect(resCancelled.json()).toEqual({ ok: false, message: 'Evento cancelado' });

    // Código inválido mesmo em evento cancelado ainda retorna passo 1 ("Ingresso inválido para este evento")
    const resInvalidOnCancelled = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${event1}/check-in`,
      headers: { cookie: orgACookie },
      payload: { code: 'ZZZZZZZZ' }
    });
    expect(resInvalidOnCancelled.statusCode).toBe(200);
    expect(resInvalidOnCancelled.json()).toEqual({
      ok: false,
      message: 'Ingresso inválido para este evento'
    });
  });

  it('C-F05-02 (R03, R05, R12 / XF-07, XF-08): painel soma vitrine + parceiro (userId null) e receita por preço vigente', async () => {
    const eventId = await createPublishedEvent(orgACookie, 'Evento Painel R12', 3, 10000);

    // 1º ingresso a R$ 100,00 pela vitrine (userId preenchido)
    const buyVitrine = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' }
    });
    expect(buyVitrine.statusCode).toBe(202);
    const code1 = buyVitrine.json().code as string;

    // 2º ingresso a R$ 100,00 via compra estilo parceiro (userId = null)
    const buyPartner = await purchaseTicket(db, {
      eventId,
      userId: null,
      buyerEmail: 'parceiro@example.com',
      cardNumber: '4000000000000001',
      gatewayDelayScale: 0.02
    });
    expect(buyPartner.status).toBe('pending');

    await sleep(250);

    // Alterar preço do evento para R$ 150,00
    const patch = await app.inject({
      method: 'PATCH',
      url: `/api/organizer/events/${eventId}`,
      headers: { cookie: orgACookie },
      payload: { priceCents: 15000 }
    });
    expect(patch.statusCode).toBe(200);

    // 3º ingresso a R$ 150,00 pela vitrine
    const buyAfterPriceChange = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' }
    });
    expect(buyAfterPriceChange.statusCode).toBe(202);

    await sleep(250);

    // Fazer check-in em 1 ingresso
    const checkIn = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eventId}/check-in`,
      headers: { cookie: orgACookie },
      payload: { code: code1 }
    });
    expect(checkIn.statusCode).toBe(200);
    expect(checkIn.json()).toEqual({ ok: true, message: 'Entrada liberada' });

    const dash = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${eventId}/dashboard`,
      headers: { cookie: orgACookie }
    });
    expect(dash.statusCode).toBe(200);
    expect(dash.json()).toEqual({
      confirmed: 3,
      pending: 0,
      checkedIn: 1,
      availableSeats: 0,
      revenueCents: 35000,
      refunded: 0
    });

    // Verificar comportamento com evento cancelado e ingressos estornados
    await db.query(`UPDATE events SET status = 'cancelled', updated_at = NOW() WHERE id = $1`, [
      eventId
    ]);
    await db.query(
      `UPDATE tickets SET status = 'refunded', updated_at = NOW() WHERE event_id = $1 AND status = 'confirmed'`,
      [eventId]
    );

    const dashCancelled = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${eventId}/dashboard`,
      headers: { cookie: orgACookie }
    });
    expect(dashCancelled.statusCode).toBe(200);
    expect(dashCancelled.json()).toEqual({
      confirmed: 0,
      pending: 0,
      checkedIn: 0,
      availableSeats: 0,
      revenueCents: 0,
      refunded: 3
    });
  });

  it('C-F05-03 (R13 / XF-06): autorização estrita no painel e check-in (403 Org B / Participante, 401 visitante, 404 inexistente)', async () => {
    const eventA = await createPublishedEvent(orgACookie, 'Evento Isolado Org A', 5, 10000);

    // Organizador B -> 403
    const dashOrgB = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${eventA}/dashboard`,
      headers: { cookie: orgBCookie }
    });
    expect(dashOrgB.statusCode).toBe(403);
    expect(dashOrgB.json()).toEqual({ error: 'forbidden' });

    const checkOrgB = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eventA}/check-in`,
      headers: { cookie: orgBCookie },
      payload: { code: 'ZZZZZZZZ' }
    });
    expect(checkOrgB.statusCode).toBe(403);
    expect(checkOrgB.json()).toEqual({ error: 'forbidden' });

    // Participante -> 403
    const dashPart = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${eventA}/dashboard`,
      headers: { cookie: partCookie }
    });
    expect(dashPart.statusCode).toBe(403);

    const checkPart = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eventA}/check-in`,
      headers: { cookie: partCookie },
      payload: { code: 'ZZZZZZZZ' }
    });
    expect(checkPart.statusCode).toBe(403);

    // Visitante não autenticado -> 401
    const dashAnon = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${eventA}/dashboard`
    });
    expect(dashAnon.statusCode).toBe(401);

    const checkAnon = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eventA}/check-in`,
      payload: { code: 'ZZZZZZZZ' }
    });
    expect(checkAnon.statusCode).toBe(401);

    // Evento inexistente -> 404
    const dashNotFound = await app.inject({
      method: 'GET',
      url: '/api/organizer/events/evt_inexistente/dashboard',
      headers: { cookie: orgACookie }
    });
    expect(dashNotFound.statusCode).toBe(404);
    expect(dashNotFound.json()).toEqual({ error: 'event_not_found' });

    const checkNotFound = await app.inject({
      method: 'POST',
      url: '/api/organizer/events/evt_inexistente/check-in',
      headers: { cookie: orgACookie },
      payload: { code: 'ZZZZZZZZ' }
    });
    expect(checkNotFound.statusCode).toBe(404);
    expect(checkNotFound.json()).toEqual({ error: 'event_not_found' });
  });
});
