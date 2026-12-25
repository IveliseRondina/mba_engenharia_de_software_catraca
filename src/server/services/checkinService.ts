import type { Pool } from 'pg';
import { AppError, type EventStatus } from './eventService.js';

export interface CheckInResult {
  ok: boolean;
  message: string;
}

export async function performCheckIn(
  db: Pool,
  eventId: string,
  organizerId: string,
  rawCode: unknown
): Promise<CheckInResult> {
  const code = typeof rawCode === 'string' ? rawCode.trim().toUpperCase() : '';

  const client = await db.connect();
  try {
    await client.query('BEGIN');

    const eventRes = await client.query<{
      id: string;
      organizer_id: string;
      status: EventStatus;
    }>(`SELECT id, organizer_id, status FROM events WHERE id = $1 FOR SHARE`, [eventId]);

    const event = eventRes.rows[0];
    if (!event) {
      throw new AppError(404, 'event_not_found');
    }
    if (event.organizer_id !== organizerId) {
      throw new AppError(403, 'forbidden');
    }

    if (!code) {
      await client.query('COMMIT');
      return { ok: false, message: 'Ingresso inválido para este evento' };
    }

    const ticketRes = await client.query<{
      id: string;
      status: string;
      checked_in: boolean;
    }>(
      `SELECT id, status, checked_in
       FROM tickets
       WHERE code = $1 AND event_id = $2
       FOR UPDATE`,
      [code, eventId]
    );

    const ticket = ticketRes.rows[0];

    // R10 strict precedence:
    // 1. Ticket does not exist for this eventId
    if (!ticket) {
      await client.query('COMMIT');
      return { ok: false, message: 'Ingresso inválido para este evento' };
    }

    // 2. Event is cancelled
    if (event.status === 'cancelled') {
      await client.query('COMMIT');
      return { ok: false, message: 'Evento cancelado' };
    }

    // 3. Ticket is not confirmed
    if (ticket.status !== 'confirmed') {
      await client.query('COMMIT');
      return { ok: false, message: 'Ingresso não confirmado' };
    }

    // 4. Ticket already checked in
    if (ticket.checked_in) {
      await client.query('COMMIT');
      return { ok: false, message: 'Ingresso já utilizado' };
    }

    // 5. Mark as checked in
    await client.query(
      `UPDATE tickets
       SET checked_in = TRUE, checked_in_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [ticket.id]
    );

    await client.query('COMMIT');
    return { ok: true, message: 'Entrada liberada' };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
