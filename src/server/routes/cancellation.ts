import type { FastifyInstance } from 'fastify';
import { requireOrganizer } from '../auth/middleware.js';
import { AppError } from '../services/eventService.js';
import { cancelEvent } from '../services/cancellationService.js';

export async function cancellationRoutes(app: FastifyInstance): Promise<void> {
  app.post<{ Params: { eventId: string } }>(
    '/api/organizer/events/:eventId/cancel',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      try {
        const result = await cancelEvent(app.db, request.params.eventId, request.user!.id);
        return reply.status(200).send(result);
      } catch (err) {
        if (err instanceof AppError) {
          return reply.status(err.statusCode).send({ error: err.code });
        }
        throw err;
      }
    }
  );
}
