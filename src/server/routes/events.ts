import type { FastifyInstance, FastifyReply } from 'fastify';
import { requireOrganizer } from '../auth/middleware.js';
import {
  AppError,
  createEvent,
  getOrganizerEvent,
  getPublicEvent,
  listOrganizerEvents,
  listPublicEvents,
  publishEvent,
  updateEvent
} from '../services/eventService.js';

function handleError(err: unknown, reply: FastifyReply) {
  if (err instanceof AppError) {
    return reply.status(err.statusCode).send({ error: err.code });
  }
  throw err;
}

export async function eventRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/events', async (_request, reply) => {
    const events = await listPublicEvents(app.db);
    return reply.status(200).send(events);
  });

  app.get<{ Params: { eventId: string } }>('/api/events/:eventId', async (request, reply) => {
    try {
      const event = await getPublicEvent(app.db, request.params.eventId);
      return reply.status(200).send(event);
    } catch (err) {
      return handleError(err, reply);
    }
  });

  app.get('/api/organizer/events', { preHandler: requireOrganizer }, async (request, reply) => {
    const events = await listOrganizerEvents(app.db, request.user!.id);
    return reply.status(200).send(events);
  });

  app.post('/api/organizer/events', { preHandler: requireOrganizer }, async (request, reply) => {
    try {
      const event = await createEvent(
        app.db,
        request.user!.id,
        (request.body ?? {}) as Record<string, unknown>
      );
      return reply.status(201).send(event);
    } catch (err) {
      return handleError(err, reply);
    }
  });

  app.get<{ Params: { eventId: string } }>(
    '/api/organizer/events/:eventId',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      try {
        const event = await getOrganizerEvent(app.db, request.params.eventId, request.user!.id);
        return reply.status(200).send(event);
      } catch (err) {
        return handleError(err, reply);
      }
    }
  );

  app.patch<{ Params: { eventId: string } }>(
    '/api/organizer/events/:eventId',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      try {
        const event = await updateEvent(
          app.db,
          request.params.eventId,
          request.user!.id,
          (request.body ?? {}) as Record<string, unknown>
        );
        return reply.status(200).send(event);
      } catch (err) {
        return handleError(err, reply);
      }
    }
  );

  app.post<{ Params: { eventId: string } }>(
    '/api/organizer/events/:eventId/publish',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      try {
        const event = await publishEvent(app.db, request.params.eventId, request.user!.id);
        return reply.status(200).send(event);
      } catch (err) {
        return handleError(err, reply);
      }
    }
  );
}
