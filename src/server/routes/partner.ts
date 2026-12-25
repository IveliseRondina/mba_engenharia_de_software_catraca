import type { FastifyInstance } from 'fastify';
import { requirePartnerApiKey } from '../auth/partnerAuth.js';
import { AppError, listPublicEvents } from '../services/eventService.js';
import { purchaseTicket } from '../services/purchaseService.js';

interface PartnerTicketRow {
  id: string;
  code: string;
  event_id: string;
  status: 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';
  checked_in: boolean;
}

export async function partnerRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/partner/events', { preHandler: requirePartnerApiKey }, async (_request, reply) => {
    const events = await listPublicEvents(app.db);
    return reply.status(200).send(
      events.map((event) => ({
        id: event.id,
        name: event.name,
        startsAt: event.startsAt,
        priceCents: event.priceCents,
        availableSeats: event.availableSeats
      }))
    );
  });

  app.post<{ Params: { eventId: string } }>(
    '/api/partner/events/:eventId/purchases',
    { preHandler: requirePartnerApiKey },
    async (request, reply) => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      try {
        const result = await purchaseTicket(app.db, {
          eventId: request.params.eventId,
          userId: null,
          buyerEmail: body.buyerEmail,
          cardNumber: body.cardNumber,
          gatewayDelayScale: app.gatewayDelayScale
        });
        return reply.status(202).send(result);
      } catch (err) {
        if (err instanceof AppError) {
          return reply.status(err.statusCode).send({ error: err.code });
        }
        throw err;
      }
    }
  );

  app.get<{ Params: { ticketId: string } }>(
    '/api/partner/tickets/:ticketId',
    { preHandler: requirePartnerApiKey },
    async (request, reply) => {
      const res = await app.db.query<PartnerTicketRow>(
        `SELECT id, code, event_id, status, checked_in
         FROM tickets
         WHERE id = $1`,
        [request.params.ticketId]
      );
      const row = res.rows[0];
      if (!row) {
        return reply.status(404).send({ error: 'ticket_not_found' });
      }
      return reply.status(200).send({
        ticketId: row.id,
        code: row.code,
        eventId: row.event_id,
        status: row.status,
        checkedIn: Boolean(row.checked_in)
      });
    }
  );
}
