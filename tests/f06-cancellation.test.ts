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

describe('F06 — Cancelamento Irreversível de Evento e Reconciliação com Gateway', () => {
  let db: Pool;
  let app: FastifyInstance;
  let orgACookie: string;
  let orgBCookie: string;
  let partCookie: string;

  beforeAll(async () => {
    db = createPool(testDbUrl);
    await runMigrations(db);
    await runSeed(db);
    // Scale 0.02: fast card (2-5s) -> 40-100ms; slow card (30-40s) -> 600-800ms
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
        name: 'Participante F06',
        email: `part_f06_${Date.now()}@example.com`,
        password: 'password123'
      }
    });
    partCookie = extractCookie(reg.headers['set-cookie']);
  });

  afterAll(async () => {
    await app.close();
    await db.end();
  });

  async function createEvent(
    cookie: string,
    name: string,
    capacity = 10,
    priceCents = 10000,
    publish = true
  ): Promise<string> {
    const c = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      headers: { cookie },
      payload: { name, startsAt: futureIso(25), location: 'Arena F06', capacity, priceCents }
    });
    expect(c.statusCode).toBe(201);
    const id = c.json().id as string;
    if (publish) {
      const p = await app.inject({
        method: 'POST',
        url: `/api/organizer/events/${id}/publish`,
        headers: { cookie }
      });
      expect(p.statusCode).toBe(200);
    }
    return id;
  }

  it('XF-09 (R13): apenas o organizador dono pode cancelar (401 visitante, 403 Org B e participante)', async () => {
    const eventId = await createEvent(orgACookie, 'Evento Auth F06');

    const visitorRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eventId}/cancel`
    });
    expect(visitorRes.statusCode).toBe(401);

    const partRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eventId}/cancel`,
      headers: { cookie: partCookie }
    });
    expect(partRes.statusCode).toBe(403);

    const orgBRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eventId}/cancel`,
      headers: { cookie: orgBCookie }
    });
    expect(orgBRes.statusCode).toBe(403);
    expect(orgBRes.json()).toEqual({ error: 'forbidden' });

    const checkEvent = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${eventId}`,
      headers: { cookie: orgACookie }
    });
    expect(checkEvent.statusCode).toBe(200);
    expect(checkEvent.json().status).toBe('published');
  });

  it('Regras de status: não permite cancelar rascunho (409), evento inexistente (404) nem cancelar duas vezes (409)', async () => {
    const draftId = await createEvent(orgACookie, 'Evento Rascunho F06', 10, 5000, false);

    const cancelDraft = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${draftId}/cancel`,
      headers: { cookie: orgACookie }
    });
    expect(cancelDraft.statusCode).toBe(409);
    expect(cancelDraft.json()).toEqual({ error: 'cannot_cancel_draft' });

    const notFound = await app.inject({
      method: 'POST',
      url: '/api/organizer/events/evt_nao_existe/cancel',
      headers: { cookie: orgACookie }
    });
    expect(notFound.statusCode).toBe(404);
    expect(notFound.json()).toEqual({ error: 'event_not_found' });
  });

  it('XF-10 (R02, R05, R11): cancelamento irreversível remove da vitrine, bloqueia compras, edição e republicação', async () => {
    const eventId = await createEvent(orgACookie, 'Evento Irreversível F06', 5, 12000);

    const cancelRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eventId}/cancel`,
      headers: { cookie: orgACookie }
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().status).toBe('cancelled');
    expect(cancelRes.json().availableSeats).toBe(0);
    expect(cancelRes.json().refundedCount).toBe(0);
    expect(cancelRes.json().cancelledCount).toBe(0);

    // Segunda tentativa de cancelar -> 409 already_cancelled
    const cancelAgain = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eventId}/cancel`,
      headers: { cookie: orgACookie }
    });
    expect(cancelAgain.statusCode).toBe(409);
    expect(cancelAgain.json()).toEqual({ error: 'already_cancelled' });

    // Desaparece de GET /api/events e GET /api/events/:id
    const publicList = await app.inject({ method: 'GET', url: '/api/events' });
    expect(publicList.statusCode).toBe(200);
    const found = publicList.json().find((e: { id: string }) => e.id === eventId);
    expect(found).toBeUndefined();

    const publicDetail = await app.inject({ method: 'GET', url: `/api/events/${eventId}` });
    expect(publicDetail.statusCode).toBe(404);

    // Bloqueia nova compra -> 404 event_not_available
    const buyRes = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' }
    });
    expect(buyRes.statusCode).toBe(404);
    expect(buyRes.json()).toEqual({ error: 'event_not_available' });

    // Bloqueia PATCH edição -> 409 event_cancelled
    const patchRes = await app.inject({
      method: 'PATCH',
      url: `/api/organizer/events/${eventId}`,
      headers: { cookie: orgACookie },
      payload: { name: 'Tentativa de Edição' }
    });
    expect(patchRes.statusCode).toBe(409);
    expect(patchRes.json()).toEqual({ error: 'event_cancelled' });

    // Bloqueia POST republicação -> 409 event_cancelled
    const publishRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eventId}/publish`,
      headers: { cookie: orgACookie }
    });
    expect(publishRes.statusCode).toBe(409);
    expect(publishRes.json()).toEqual({ error: 'event_cancelled' });

    // Visão do organizador confirma status cancelled e availableSeats === 0
    const orgDetail = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${eventId}`,
      headers: { cookie: orgACookie }
    });
    expect(orgDetail.statusCode).toBe(200);
    expect(orgDetail.json().status).toBe('cancelled');
    expect(orgDetail.json().availableSeats).toBe(0);
  });

  it('XF-11 (R11): confirmed -> refunded, pending -> cancelled e resposta tardia do gateway (0003) é ignorada', async () => {
    const eventId = await createEvent(orgACookie, 'Evento Reconciliação F06', 10, 15000);

    // T5: cartão lento 0003 (600-800ms em scale 0.02)
    const buyT5 = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000003' }
    });
    expect(buyT5.statusCode).toBe(202);
    const t5Id = buyT5.json().ticketId as string;

    // T6: cartão rápido 0001 (40-100ms em scale 0.02)
    const buyT6 = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      headers: { cookie: partCookie },
      payload: { cardNumber: '4000000000000001' }
    });
    expect(buyT6.statusCode).toBe(202);
    const t6Id = buyT6.json().ticketId as string;

    // Aguardar T6 confirmar (~100ms), antes de T5 responder (~600-800ms)
    await sleep(220);

    const beforeCancel = await app.inject({
      method: 'GET',
      url: '/api/me/tickets',
      headers: { cookie: partCookie }
    });
    const t5Before = beforeCancel.json().find((t: { ticketId: string }) => t.ticketId === t5Id);
    const t6Before = beforeCancel.json().find((t: { ticketId: string }) => t.ticketId === t6Id);
    expect(t5Before.status).toBe('pending');
    expect(t6Before.status).toBe('confirmed');

    // Cancelar evento ANTES de o gateway de T5 responder
    const cancelRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eventId}/cancel`,
      headers: { cookie: orgACookie }
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().status).toBe('cancelled');
    expect(cancelRes.json().availableSeats).toBe(0);
    expect(cancelRes.json().refundedCount).toBe(1);
    expect(cancelRes.json().cancelledCount).toBe(1);

    // Verificar imediatamente: T6 -> refunded, T5 -> cancelled
    const rightAfterCancel = await app.inject({
      method: 'GET',
      url: '/api/me/tickets',
      headers: { cookie: partCookie }
    });
    const t5After = rightAfterCancel.json().find((t: { ticketId: string }) => t.ticketId === t5Id);
    const t6After = rightAfterCancel.json().find((t: { ticketId: string }) => t.ticketId === t6Id);
    expect(t6After.status).toBe('refunded');
    expect(t5After.status).toBe('cancelled');

    // Aguardar além do tempo máximo de resposta do gateway de T5 (800ms)
    await sleep(900);

    // Resposta tardia do gateway deve ter sido ignorada: T5 continua cancelled, T6 continua refunded
    const afterLateGateway = await app.inject({
      method: 'GET',
      url: '/api/me/tickets',
      headers: { cookie: partCookie }
    });
    const t5Final = afterLateGateway.json().find((t: { ticketId: string }) => t.ticketId === t5Id);
    const t6Final = afterLateGateway.json().find((t: { ticketId: string }) => t.ticketId === t6Id);
    expect(t5Final.status).toBe('cancelled');
    expect(t6Final.status).toBe('refunded');
  });
});
