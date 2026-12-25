import type { Pool } from 'pg';
import { AppError, type EventStatus } from './eventService.js';

export interface EventDashboardDTO {
  confirmed: number;
  pending: number;
  checkedIn: number;
  availableSeats: number;
  revenueCents: number;
  refunded: number;
}

export async function getEventDashboard(
  db: Pool,
  eventId: string,
  organizerId: string
): Promise<EventDashboardDTO> {
  const eventRes = await db.query<{
    id: string;
    organizer_id: string;
    capacity: number;
    status: EventStatus;
  }>(`SELECT id, organizer_id, capacity, status FROM events WHERE id = $1`, [eventId]);

  const event = eventRes.rows[0];
  if (!event) {
    throw new AppError(404, 'event_not_found');
  }
  if (event.organizer_id !== organizerId) {
    throw new AppError(403, 'forbidden');
  }

  const aggRes = await db.query<{
    confirmed: number;
    pending: number;
    checked_in: number;
    revenue_cents: string | number;
    refunded: number;
  }>(
    `SELECT
       COUNT(*) FILTER (WHERE status = 'confirmed')::int AS confirmed,
       COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
       COUNT(*) FILTER (WHERE status = 'confirmed' AND checked_in = TRUE)::int AS checked_in,
       COALESCE(SUM(price_cents) FILTER (WHERE status = 'confirmed'), 0) AS revenue_cents,
       COUNT(*) FILTER (WHERE status = 'refunded')::int AS refunded
     FROM tickets
     WHERE event_id = $1`,
    [eventId]
  );

  const row = aggRes.rows[0];
  const confirmed = Number(row?.confirmed ?? 0);
  const pending = Number(row?.pending ?? 0);
  const checkedIn = Number(row?.checked_in ?? 0);
  const revenueCents = Number(row?.revenue_cents ?? 0);
  const refunded = Number(row?.refunded ?? 0);
  const availableSeats =
    event.status === 'cancelled' ? 0 : Math.max(0, event.capacity - (confirmed + pending));

  return {
    confirmed,
    pending,
    checkedIn,
    availableSeats,
    revenueCents,
    refunded
  };
}
