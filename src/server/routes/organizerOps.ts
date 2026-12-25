import type { FastifyInstance, FastifyReply } from 'fastify';
import { requireOrganizer } from '../auth/middleware.js';
import { AppError } from '../services/eventService.js';
import { getEventDashboard } from '../services/dashboardService.js';
import { performCheckIn } from '../services/checkinService.js';

function handleError(err: unknown, reply: FastifyReply) {
  if (err instanceof AppError) {
    return reply.status(err.statusCode).send({ error: err.code });
  }
  throw err;
}

export async function organizerOpsRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Params: { eventId: string } }>(
    '/api/organizer/events/:eventId/dashboard',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      try {
        const dashboard = await getEventDashboard(
          app.db,
          request.params.eventId,
          request.user!.id
        );
        return reply.status(200).send(dashboard);
      } catch (err) {
        return handleError(err, reply);
      }
    }
  );

  app.post<{ Params: { eventId: string }; Body: { code?: unknown } }>(
    '/api/organizer/events/:eventId/check-in',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      try {
        const body = (request.body ?? {}) as { code?: unknown };
        const result = await performCheckIn(
          app.db,
          request.params.eventId,
          request.user!.id,
          body.code
        );
        return reply.status(200).send(result);
      } catch (err) {
        return handleError(err, reply);
      }
    }
  );
}
