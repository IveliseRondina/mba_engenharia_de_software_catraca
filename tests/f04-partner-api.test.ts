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

const PARTNER_KEY = 'test-partner-api-key-f04';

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

describe('F04 — API de Parceiros (/api/partner/*)', () => {
  let db: Pool;
  let app: FastifyInstance;
  let orgCookie: string;
  let partCookie: string;

  beforeAll(async () => {
    db = createPool(testDbUrl);
    await runMigrations(db);
    await runSeed(db);
    app = await buildApp({
      db,
      partnerApiKey: PARTNER_KEY,
      gatewayDelayScale: 0.02
    });

    const loginOrg = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: SEED_USERS[0].email, password: SEED_USERS[0].password }
    });
    orgCookie = extractCookie(loginOrg.headers['set-cookie']);

    const regPart = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        name: 'Participante F04',
        email: `part_f04_${Date.now()}@example.com`,
        password: 'password123'
      }
    });
    partCookie = extractCookie(regPart.headers['set-cookie']);
  });

  afterAll(async () => {
    await app.close();
    await db.end();
  });

  async function createDraftEvent(
    name: string,
    capacity: number,
    priceCents: number,
    daysAhead = 25
  ): Promise<string> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie: orgCookie },
      payload: {
        name,
        startsAt: futureIso(daysAhead),
        location: 'Arena F04',
        capacity,
        priceCents
      }
    });
    expect(res.statusCode).toBe(201);
    return res.json().id as string;
  }

  async function publishEvent(eventId: string): Promise<void> {
    const res = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eventId}/publish`,
      headers: { cookie: orgCookie }
    });
    expect(res.statusCode).toBe(200);
  }

  it('C-F04-01: exige X-Api-Key válida nas 3 rotas (401 unauthorized sem chave ou chave inválida)', async () => {
    const routes: Array<{ method: 'GET' | 'POST'; url: string; payload?: Record<string, unknown> }> = [
      { method: 'GET', url: '/api/partner/events' },
      {
        method: 'POST',
        url: '/api/partner/events/evt_any/purchases',
        payload: { buyerEmail: 'partner@example.com', cardNumber: '4000000000000001' }
      },
      { method: 'GET', url: '/api/partner/tickets/tkt_any' }
    ];

    for (const route of routes) {
      const noKeyRes = await app.inject({
        method: route.method,
        url: route.url,
        payload: route.payload
      });
      expect(noKeyRes.statusCode).toBe(401);
      expect(noKeyRes.json()).toEqual({ error: 'unauthorized' });

      const wrongKeyRes = await app.inject({
        method: route.method,
        url: route.url,
        headers: { 'x-api-key': 'wrong-key' },
        payload: route.payload
      });
      expect(wrongKeyRes.statusCode).toBe(401);
      expect(wrongKeyRes.json()).toEqual({ error: 'unauthorized' });
    }
  });

  it('C-F04-02: rascunho oculto em GET /api/partner/events e bloqueado no POST; publicado visível com campos exatos', async () => {
    const eventId = await createDraftEvent('Jazz Parceiro F04', 10, 12500, 15);

    const listDraft = await app.inject({
      method: 'GET',
      url: '/api/partner/events',
      headers: { 'X-Api-Key': PARTNER_KEY }
    });
    expect(listDraft.statusCode).toBe(200);
    const foundDraft = listDraft.json().find((e: { id: string }) => e.id === eventId);
    expect(foundDraft).toBeUndefined();

    const buyDraft = await app.inject({
      method: 'POST',
      url: `/api/partner/events/${eventId}/purchases`,
      headers: { 'x-api-key': PARTNER_KEY },
      payload: { buyerEmail: 'cliente@parceiro.com', cardNumber: '4000000000000001' }
    });
    expect(buyDraft.statusCode).toBe(404);
    expect(buyDraft.json()).toEqual({ error: 'event_not_available' });

    await publishEvent(eventId);

    const listPublished = await app.inject({
      method: 'GET',
      url: '/api/partner/events',
      headers: { 'x-api-key': PARTNER_KEY }
    });
    expect(listPublished.statusCode).toBe(200);
    const events = listPublished.json() as Array<Record<string, unknown>>;
    const published = events.find((e) => e.id === eventId);
    expect(published).toBeDefined();
    expect(Object.keys(published!).sort()).toEqual([
      'availableSeats',
      'id',
      'name',
      'priceCents',
      'startsAt'
    ]);
    expect(published!.name).toBe('Jazz Parceiro F04');
    expect(published!.priceCents).toBe(12500);
    expect(published!.availableSeats).toBe(10);
  });

  it('C-F04-03: respeita ordem estrita de validação (422 -> 404 -> 409) e consulta ingresso (404 / 200 vitrine)', async () => {
    // 1. Corpo inválido (cartão "123") mesmo em evento inexistente -> 422 invalid_request
    const invalidCardRes = await app.inject({
      method: 'POST',
      url: '/api/partner/events/evt_inexistente/purchases',
      headers: { 'x-api-key': PARTNER_KEY },
      payload: { buyerEmail: 'valido@parceiro.com', cardNumber: '123' }
    });
    expect(invalidCardRes.statusCode).toBe(422);
    expect(invalidCardRes.json()).toEqual({ error: 'invalid_request' });

    // Email malformado mesmo em evento inexistente -> 422 invalid_request
    const invalidEmailRes = await app.inject({
      method: 'POST',
      url: '/api/partner/events/evt_inexistente/purchases',
      headers: { 'x-api-key': PARTNER_KEY },
      payload: { buyerEmail: 'email-invalido', cardNumber: '4000000000000001' }
    });
    expect(invalidEmailRes.statusCode).toBe(422);
    expect(invalidEmailRes.json()).toEqual({ error: 'invalid_request' });

    // 2. Payload válido em evento inexistente -> 404 event_not_available
    const missingEventRes = await app.inject({
      method: 'POST',
      url: '/api/partner/events/evt_inexistente/purchases',
      headers: { 'x-api-key': PARTNER_KEY },
      payload: { buyerEmail: 'valido@parceiro.com', cardNumber: '4000000000000001' }
    });
    expect(missingEventRes.statusCode).toBe(404);
    expect(missingEventRes.json()).toEqual({ error: 'event_not_available' });

    // 3. Evento publicado lotação 1 -> 1a compra 202, 2a compra 409 sold_out
    const eventId = await createDraftEvent('Evento Unico F04', 1, 8000, 18);
    await publishEvent(eventId);

    const buyVitrine = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' }
    });
    expect(buyVitrine.statusCode).toBe(202);
    const vitrineTicketId = buyVitrine.json().ticketId as string;
    const vitrineCode = buyVitrine.json().code as string;

    const soldOutRes = await app.inject({
      method: 'POST',
      url: `/api/partner/events/${eventId}/purchases`,
      headers: { 'x-api-key': PARTNER_KEY },
      payload: { buyerEmail: 'segundo@parceiro.com', cardNumber: '4000000000000001' }
    });
    expect(soldOutRes.statusCode).toBe(409);
    expect(soldOutRes.json()).toEqual({ error: 'sold_out' });

    // Consulta de ticket inexistente -> 404 ticket_not_found
    const missingTicketRes = await app.inject({
      method: 'GET',
      url: '/api/partner/tickets/tkt_inexistente',
      headers: { 'x-api-key': PARTNER_KEY }
    });
    expect(missingTicketRes.statusCode).toBe(404);
    expect(missingTicketRes.json()).toEqual({ error: 'ticket_not_found' });

    // Consulta de ticket comprado pela vitrine -> 200 com checkedIn boolean
    const vitrineLookupRes = await app.inject({
      method: 'GET',
      url: `/api/partner/tickets/${vitrineTicketId}`,
      headers: { 'x-api-key': PARTNER_KEY }
    });
    expect(vitrineLookupRes.statusCode).toBe(200);
    const ticketBody = vitrineLookupRes.json();
    expect(ticketBody).toEqual({
      ticketId: vitrineTicketId,
      code: vitrineCode,
      eventId,
      status: expect.stringMatching(/^(pending|confirmed)$/),
      checkedIn: false
    });
    expect(typeof ticketBody.checkedIn).toBe('boolean');
  });

  it('C-F04-04 (concorrência): 30 compras simultâneas em evento lotação 5 -> exatamente 5x 202 e 25x 409 sold_out', async () => {
    const eventId = await createDraftEvent('Concorrencia Parceiro F04', 5, 9500, 22);
    await publishEvent(eventId);

    const responses = await Promise.all(
      Array.from({ length: 30 }, (_, idx) =>
        app.inject({
          method: 'POST',
          url: `/api/partner/events/${eventId}/purchases`,
          headers: { 'x-api-key': PARTNER_KEY },
          payload: {
            buyerEmail: `burst_${idx}@parceiro.com`,
            cardNumber: '4000000000000001'
          }
        })
      )
    );

    const accepted = responses.filter((r) => r.statusCode === 202);
    const soldOut = responses.filter((r) => r.statusCode === 409);
    expect(accepted).toHaveLength(5);
    expect(soldOut).toHaveLength(25);
    for (const r of soldOut) {
      expect(r.json()).toEqual({ error: 'sold_out' });
    }
    for (const r of accepted) {
      const body = r.json();
      expect(body.ticketId).toMatch(/^tkt_/);
      expect(body.code).toHaveLength(8);
      expect(body.status).toBe('pending');
    }
  });

  it('C-F04-04 (gateway assíncrono): 0001 confirma e 0004 recusa liberando vaga após pending', async () => {
    // 1. Cartão 0001 -> pending -> confirmed
    const eventConfirmId = await createDraftEvent('Gateway 0001 F04', 2, 10000, 20);
    await publishEvent(eventConfirmId);

    const buyConfirm = await app.inject({
      method: 'POST',
      url: `/api/partner/events/${eventConfirmId}/purchases`,
      headers: { 'x-api-key': PARTNER_KEY },
      payload: { buyerEmail: 'confirm@parceiro.com', cardNumber: '4000000000000001' }
    });
    expect(buyConfirm.statusCode).toBe(202);
    const { ticketId: confirmTicketId, code: confirmCode, status: initialStatus } = buyConfirm.json();
    expect(initialStatus).toBe('pending');

    // Aguarda gateway confirmar (5s * 0.02 = 100ms)
    await sleep(300);

    const afterConfirm = await app.inject({
      method: 'GET',
      url: `/api/partner/tickets/${confirmTicketId}`,
      headers: { 'x-api-key': PARTNER_KEY }
    });
    expect(afterConfirm.statusCode).toBe(200);
    expect(afterConfirm.json()).toEqual({
      ticketId: confirmTicketId,
      code: confirmCode,
      eventId: eventConfirmId,
      status: 'confirmed',
      checkedIn: false
    });

    // 2. Cartão 0004 -> ocupa vaga enquanto pending, depois declined libera vaga
    const eventDeclineId = await createDraftEvent('Gateway 0004 F04', 1, 10000, 21);
    await publishEvent(eventDeclineId);

    const buyDecline = await app.inject({
      method: 'POST',
      url: `/api/partner/events/${eventDeclineId}/purchases`,
      headers: { 'x-api-key': PARTNER_KEY },
      payload: { buyerEmail: 'decline@parceiro.com', cardNumber: '4000000000000004' }
    });
    expect(buyDecline.statusCode).toBe(202);
    const declineTicketId = buyDecline.json().ticketId as string;

    // Enquanto pending, availableSeats deve ser 0 e nova compra deve falhar com 409 sold_out
    const listDuringPending = await app.inject({
      method: 'GET',
      url: '/api/partner/events',
      headers: { 'x-api-key': PARTNER_KEY }
    });
    const evtPending = listDuringPending.json().find((e: { id: string }) => e.id === eventDeclineId);
    expect(evtPending.availableSeats).toBe(0);

    const blockedBuy = await app.inject({
      method: 'POST',
      url: `/api/partner/events/${eventDeclineId}/purchases`,
      headers: { 'x-api-key': PARTNER_KEY },
      payload: { buyerEmail: 'outro@parceiro.com', cardNumber: '4000000000000001' }
    });
    expect(blockedBuy.statusCode).toBe(409);
    expect(blockedBuy.json()).toEqual({ error: 'sold_out' });

    // Aguarda gateway recusar (40s * 0.02 = 800ms -> esperar 1000ms)
    await sleep(1000);

    const afterDecline = await app.inject({
      method: 'GET',
      url: `/api/partner/tickets/${declineTicketId}`,
      headers: { 'x-api-key': PARTNER_KEY }
    });
    expect(afterDecline.statusCode).toBe(200);
    expect(afterDecline.json().status).toBe('declined');

    const listAfterDecline = await app.inject({
      method: 'GET',
      url: '/api/partner/events',
      headers: { 'x-api-key': PARTNER_KEY }
    });
    const evtAfter = listAfterDecline.json().find((e: { id: string }) => e.id === eventDeclineId);
    expect(evtAfter.availableSeats).toBe(1);
  });
});
