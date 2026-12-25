import type { FastifyInstance } from 'fastify';
import { requireParticipant } from '../auth/middleware.js';
import { AppError } from '../services/eventService.js';
import { listUserTickets, purchaseTicket } from '../services/purchaseService.js';

export async function purchaseRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Params: { eventId: string } }>(
    '/api/events/:eventId/purchases',
    { preHandler: requireParticipant },
    async (request, reply) => {
      const body = (request.body ?? {}) as Record<string, unknown>;
      try {
        const result = await purchaseTicket(app.db, {
          eventId: request.params.eventId,
          userId: request.user!.id,
          buyerEmail: request.user!.email,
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

  app.get('/api/me/tickets', { preHandler: requireParticipant }, async (request, reply) => {
    const tickets = await listUserTickets(app.db, request.user!.id);
    return reply.status(200).send(tickets);
  });
}
