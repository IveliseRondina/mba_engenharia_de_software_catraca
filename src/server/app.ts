import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import type { Pool } from 'pg';
import { pool as defaultPool } from './db/pool.js';

export interface BuildAppOptions {
  db?: Pool;
  partnerApiKey?: string;
  sessionSecret?: string;
  gatewayDelayScale?: number;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  const db = options.db ?? defaultPool;

  app.decorate('db', db);

  await app.register(cookie);

  app.get('/health', async (_req, reply) => {
    await db.query('SELECT 1');
    return reply.status(200).send({ status: 'ok' });
  });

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
  }
}
