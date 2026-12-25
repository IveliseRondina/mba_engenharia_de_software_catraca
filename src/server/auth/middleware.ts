import type { FastifyReply, FastifyRequest } from 'fastify';
import { verifySession } from './crypto.js';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'organizer' | 'participant';
}

export const SESSION_COOKIE_NAME = 'catraca_session';

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser | null;
  }
  interface FastifyInstance {
    sessionSecret: string;
  }
}

export async function attachUser(request: FastifyRequest): Promise<void> {
  request.user = null;
  const token = request.cookies?.[SESSION_COOKIE_NAME];
  if (!token) return;
  const payload = verifySession(token, request.server.sessionSecret);
  if (!payload) return;
  request.user = {
    id: payload.userId,
    name: payload.name,
    email: payload.email,
    role: payload.role
  };
}

export async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.user) {
    return reply.status(401).send({ error: 'unauthorized' });
  }
}

export async function requireOrganizer(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.user) {
    return reply.status(401).send({ error: 'unauthorized' });
  }
  if (request.user.role !== 'organizer') {
    return reply.status(403).send({ error: 'forbidden' });
  }
}

export async function requireParticipant(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.user) {
    return reply.status(401).send({ error: 'unauthorized' });
  }
  if (request.user.role !== 'participant') {
    return reply.status(403).send({ error: 'forbidden' });
  }
}
