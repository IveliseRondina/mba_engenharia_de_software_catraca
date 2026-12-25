import type { Pool } from 'pg';
import { AppError, toEventDTO, type EventDTO, type EventRow } from './eventService.js';

export interface CancelEventResult extends EventDTO {
  refundedCount: number;
  cancelledCount: number;
}

export async function cancelEvent(
  db: Pool,
  eventId: string,
  organizerId: string
): Promise<CancelEventResult> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');

    const existingRes = await client.query<EventRow>(
      `SELECT * FROM events WHERE id = $1 FOR UPDATE`,
      [eventId]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new AppError(404, 'event_not_found');
    }
    if (existing.organizer_id !== organizerId) {
      throw new AppError(403, 'forbidden');
    }
    if (existing.status === 'draft') {
      throw new AppError(409, 'cannot_cancel_draft');
    }
    if (existing.status === 'cancelled') {
      throw new AppError(409, 'already_cancelled');
    }

    const updatedRes = await client.query<EventRow>(
      `UPDATE events
       SET status = 'cancelled', updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [eventId]
    );

    const refundedRes = await client.query(
      `UPDATE tickets
       SET status = 'refunded', updated_at = NOW()
       WHERE event_id = $1 AND status = 'confirmed'`,
      [eventId]
    );

    const cancelledRes = await client.query(
      `UPDATE tickets
       SET status = 'cancelled', updated_at = NOW()
       WHERE event_id = $1 AND status = 'pending'`,
      [eventId]
    );

    await client.query('COMMIT');

    const dto = toEventDTO(updatedRes.rows[0], 0);
    return {
      ...dto,
      refundedCount: refundedRes.rowCount ?? 0,
      cancelledCount: cancelledRes.rowCount ?? 0
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
