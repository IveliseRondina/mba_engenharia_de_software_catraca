import type { Pool, PoolClient } from 'pg';
import { generateId } from '../auth/crypto.js';

export type EventStatus = 'draft' | 'published' | 'cancelled';

export interface EventRow {
  id: string;
  organizer_id: string;
  name: string;
  starts_at: Date | string;
  location: string;
  capacity: number;
  price_cents: number;
  status: EventStatus;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface EventDTO {
  id: string;
  organizerId: string;
  name: string;
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
  status: EventStatus;
  occupiedSeats: number;
  availableSeats: number;
}

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message?: string
  ) {
    super(message ?? code);
  }
}

export async function getOccupiedSeats(
  db: Pool | PoolClient,
  eventId: string
): Promise<number> {
  const reg = await db.query<{ tbl: string | null }>(
    "SELECT to_regclass('public.tickets') AS tbl"
  );
  if (!reg.rows[0]?.tbl) {
    return 0;
  }
  const res = await db.query<{ occupied: number }>(
    `SELECT COUNT(*)::int AS occupied
     FROM tickets
     WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
    [eventId]
  );
  return res.rows[0]?.occupied ?? 0;
}

export function computeAvailableSeats(
  status: EventStatus,
  capacity: number,
  occupiedSeats: number
): number {
  if (status === 'cancelled') return 0;
  return Math.max(0, capacity - occupiedSeats);
}

export function toEventDTO(row: EventRow, occupiedSeats: number): EventDTO {
  const startsAtIso =
    row.starts_at instanceof Date ? row.starts_at.toISOString() : new Date(row.starts_at).toISOString();
  return {
    id: row.id,
    organizerId: row.organizer_id,
    name: row.name,
    startsAt: startsAtIso,
    location: row.location,
    capacity: row.capacity,
    priceCents: row.price_cents,
    status: row.status,
    occupiedSeats,
    availableSeats: computeAvailableSeats(row.status, row.capacity, occupiedSeats)
  };
}

export interface EventInput {
  name: string;
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
}

export function validateEventInput(raw: Record<string, unknown>): EventInput {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  const location = typeof raw.location === 'string' ? raw.location.trim() : '';
  const startsAtRaw = typeof raw.startsAt === 'string' ? raw.startsAt.trim() : '';
  const capacity = typeof raw.capacity === 'number' ? raw.capacity : Number(raw.capacity);
  const priceCents = typeof raw.priceCents === 'number' ? raw.priceCents : Number(raw.priceCents);

  if (!name || !location || !startsAtRaw) {
    throw new AppError(422, 'invalid_request');
  }
  const parsedDate = new Date(startsAtRaw);
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= Date.now()) {
    throw new AppError(422, 'starts_at_must_be_future');
  }
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new AppError(422, 'invalid_capacity');
  }
  if (!Number.isInteger(priceCents) || priceCents <= 0) {
    throw new AppError(422, 'invalid_price');
  }

  return {
    name,
    startsAt: parsedDate.toISOString(),
    location,
    capacity,
    priceCents
  };
}

export async function listPublicEvents(db: Pool): Promise<EventDTO[]> {
  const res = await db.query<EventRow>(
    `SELECT * FROM events WHERE status = 'published' ORDER BY starts_at ASC, created_at ASC`
  );
  const items: EventDTO[] = [];
  for (const row of res.rows) {
    const occupied = await getOccupiedSeats(db, row.id);
    items.push(toEventDTO(row, occupied));
  }
  return items;
}

export async function getPublicEvent(db: Pool, eventId: string): Promise<EventDTO> {
  const res = await db.query<EventRow>(
    `SELECT * FROM events WHERE id = $1 AND status = 'published'`,
    [eventId]
  );
  const row = res.rows[0];
  if (!row) {
    throw new AppError(404, 'event_not_found');
  }
  const occupied = await getOccupiedSeats(db, row.id);
  return toEventDTO(row, occupied);
}

export async function listOrganizerEvents(db: Pool, organizerId: string): Promise<EventDTO[]> {
  const res = await db.query<EventRow>(
    `SELECT * FROM events WHERE organizer_id = $1 ORDER BY created_at DESC`,
    [organizerId]
  );
  const items: EventDTO[] = [];
  for (const row of res.rows) {
    const occupied = await getOccupiedSeats(db, row.id);
    items.push(toEventDTO(row, occupied));
  }
  return items;
}

export async function getOrganizerEvent(
  db: Pool,
  eventId: string,
  organizerId: string
): Promise<EventDTO> {
  const res = await db.query<EventRow>(`SELECT * FROM events WHERE id = $1`, [eventId]);
  const row = res.rows[0];
  if (!row) {
    throw new AppError(404, 'event_not_found');
  }
  if (row.organizer_id !== organizerId) {
    throw new AppError(403, 'forbidden');
  }
  const occupied = await getOccupiedSeats(db, row.id);
  return toEventDTO(row, occupied);
}

export async function createEvent(
  db: Pool,
  organizerId: string,
  raw: Record<string, unknown>
): Promise<EventDTO> {
  const input = validateEventInput(raw);
  const id = generateId('evt');
  const res = await db.query<EventRow>(
    `INSERT INTO events (id, organizer_id, name, starts_at, location, capacity, price_cents, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'draft')
     RETURNING *`,
    [id, organizerId, input.name, input.startsAt, input.location, input.capacity, input.priceCents]
  );
  return toEventDTO(res.rows[0], 0);
}

export async function updateEvent(
  db: Pool,
  eventId: string,
  organizerId: string,
  raw: Record<string, unknown>
): Promise<EventDTO> {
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
    if (existing.status === 'cancelled') {
      throw new AppError(409, 'event_cancelled');
    }

    const merged: Record<string, unknown> = {
      name: raw.name !== undefined ? raw.name : existing.name,
      location: raw.location !== undefined ? raw.location : existing.location,
      startsAt:
        raw.startsAt !== undefined
          ? raw.startsAt
          : existing.starts_at instanceof Date
            ? existing.starts_at.toISOString()
            : existing.starts_at,
      capacity: raw.capacity !== undefined ? raw.capacity : existing.capacity,
      priceCents: raw.priceCents !== undefined ? raw.priceCents : existing.price_cents
    };

    const validated = validateEventInput(merged);
    const occupied = await getOccupiedSeats(client, eventId);
    if (validated.capacity < occupied) {
      throw new AppError(422, 'capacity_below_occupied');
    }

    const updatedRes = await client.query<EventRow>(
      `UPDATE events
       SET name = $2,
           starts_at = $3,
           location = $4,
           capacity = $5,
           price_cents = $6,
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        eventId,
        validated.name,
        validated.startsAt,
        validated.location,
        validated.capacity,
        validated.priceCents
      ]
    );
    await client.query('COMMIT');
    return toEventDTO(updatedRes.rows[0], occupied);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function publishEvent(
  db: Pool,
  eventId: string,
  organizerId: string
): Promise<EventDTO> {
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
    if (existing.status === 'cancelled') {
      throw new AppError(409, 'event_cancelled');
    }

    const updatedRes = await client.query<EventRow>(
      `UPDATE events SET status = 'published', updated_at = NOW() WHERE id = $1 RETURNING *`,
      [eventId]
    );
    const occupied = await getOccupiedSeats(client, eventId);
    await client.query('COMMIT');
    return toEventDTO(updatedRes.rows[0], occupied);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
