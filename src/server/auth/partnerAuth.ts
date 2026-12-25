import type { FastifyReply, FastifyRequest } from 'fastify';

export async function requirePartnerApiKey(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const apiKey = request.headers['x-api-key'];
  if (typeof apiKey !== 'string' || apiKey !== request.server.partnerApiKey) {
    return reply.status(401).send({ error: 'unauthorized' });
  }
}
