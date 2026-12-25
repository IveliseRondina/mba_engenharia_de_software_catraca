import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import type { Pool } from 'pg';
import { pool as defaultPool } from './db/pool.js';
import { attachUser } from './auth/middleware.js';
import { authRoutes } from './routes/auth.js';
import { eventRoutes } from './routes/events.js';
import { purchaseRoutes } from './routes/purchases.js';
import { partnerRoutes } from './routes/partner.js';
import { organizerOpsRoutes } from './routes/organizerOps.js';
import { cancellationRoutes } from './routes/cancellation.js';
import { clearPendingGatewayTimers } from './services/gatewayService.js';

export interface BuildAppOptions {
  db?: Pool;
  partnerApiKey?: string;
  sessionSecret?: string;
  gatewayDelayScale?: number;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  const db = options.db ?? defaultPool;
  const sessionSecret =
    options.sessionSecret ?? process.env.SESSION_SECRET ?? 'catraca-local-session-secret-2026';
  const partnerApiKey =
    options.partnerApiKey ?? process.env.PARTNER_API_KEY ?? 'catraca-partner-key-dev-2026';
  const gatewayDelayScale =
    options.gatewayDelayScale ?? Number(process.env.GATEWAY_DELAY_SCALE ?? '1');

  app.decorate('db', db);
  app.decorate('sessionSecret', sessionSecret);
  app.decorate('partnerApiKey', partnerApiKey);
  app.decorate('gatewayDelayScale', gatewayDelayScale);

  app.addHook('onClose', async () => {
    clearPendingGatewayTimers();
  });

  await app.register(cookie);
  app.addHook('preHandler', attachUser);

  app.get('/health', async (_req, reply) => {
    await db.query('SELECT 1');
    return reply.status(200).send({ status: 'ok' });
  });

  await app.register(authRoutes);
  await app.register(eventRoutes);
  await app.register(purchaseRoutes);
  await app.register(partnerRoutes);
  await app.register(organizerOpsRoutes);
  await app.register(cancellationRoutes);

  const publicDir = path.resolve(process.cwd(), 'dist/public');
  if (fs.existsSync(publicDir)) {
    await app.register(fastifyStatic, {
      root: publicDir,
      prefix: '/'
    });

    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/')) {
        return reply.status(404).send({ error: 'not_found' });
      }
      return reply.sendFile('index.html');
    });
  }

  return app;
}

declare module 'fastify' {
  interface FastifyInstance {
    db: Pool;
    partnerApiKey: string;
    gatewayDelayScale: number;
  }
}
