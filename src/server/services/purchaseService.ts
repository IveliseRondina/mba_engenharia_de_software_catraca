import crypto from 'node:crypto';
import type { Pool } from 'pg';
import { generateId } from '../auth/crypto.js';
import { AppError } from './eventService.js';
import { isValidCardNumber, scheduleGatewayProcessing } from './gatewayService.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateTicketCode(): string {
  const bytes = crypto.randomBytes(8);
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

export interface PurchaseInput {
  eventId: string;
  userId: string | null;
  buyerEmail: unknown;
  cardNumber: unknown;
  gatewayDelayScale: number;
}

export interface PurchaseResult {
  ticketId: string;
  code: string;
  status: 'pending';
}

export async function purchaseTicket(db: Pool, input: PurchaseInput): Promise<PurchaseResult> {
  const buyerEmail =
    typeof input.buyerEmail === 'string' ? input.buyerEmail.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(buyerEmail) || !isValidCardNumber(input.cardNumber)) {
    throw new AppError(422, 'invalid_request');
  }

  const client = await db.connect();
  let ticketId = '';
  let code = '';

  try {
    await client.query('BEGIN');

    const eventRes = await client.query<{
      id: string;
      capacity: number;
      price_cents: number;
      status: string;
    }>(`SELECT id, capacity, price_cents, status FROM events WHERE id = $1 FOR UPDATE`, [
      input.eventId
    ]);

    const event = eventRes.rows[0];
    if (!event || event.status !== 'published') {
      throw new AppError(404, 'event_not_available');
    }

    const occRes = await client.query<{ occupied: number }>(
      `SELECT COUNT(*)::int AS occupied
       FROM tickets
       WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
      [input.eventId]
    );
    const occupied = occRes.rows[0]?.occupied ?? 0;

    if (occupied >= event.capacity) {
      throw new AppError(409, 'sold_out');
    }

    ticketId = generateId('tkt');
    code = generateTicketCode();

    await client.query(
      `INSERT INTO tickets (id, event_id, user_id, buyer_email, code, price_cents, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'pending')`,
      [ticketId, input.eventId, input.userId, buyerEmail, code, event.price_cents]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  scheduleGatewayProcessing(db, ticketId, input.cardNumber, input.gatewayDelayScale);

  return {
    ticketId,
    code,
    status: 'pending'
  };
}

export interface UserTicketDTO {
  ticketId: string;
  eventId: string;
  eventName: string;
  startsAt: string;
  location: string;
  priceCents: number;
  status: 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';
  code: string;
  checkedIn: boolean;
}

export async function listUserTickets(db: Pool, userId: string): Promise<UserTicketDTO[]> {
  const res = await db.query<{
    id: string;
    event_id: string;
    event_name: string;
    starts_at: Date | string;
    location: string;
    price_cents: number;
    status: UserTicketDTO['status'];
    code: string;
    checked_in: boolean;
  }>(
    `SELECT t.id, t.event_id, e.name AS event_name, e.starts_at, e.location,
            t.price_cents, t.status, t.code, t.checked_in
     FROM tickets t
     JOIN events e ON e.id = t.event_id
     WHERE t.user_id = $1
     ORDER BY t.created_at DESC`,
    [userId]
  );

  return res.rows.map((r) => ({
    ticketId: r.id,
    eventId: r.event_id,
    eventName: r.event_name,
    startsAt: r.starts_at instanceof Date ? r.starts_at.toISOString() : new Date(r.starts_at).toISOString(),
    location: r.location,
    priceCents: r.price_cents,
    status: r.status,
    code: r.code,
    checkedIn: r.checked_in
  }));
}
