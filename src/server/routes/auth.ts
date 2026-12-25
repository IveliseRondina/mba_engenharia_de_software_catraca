import type { FastifyInstance } from 'fastify';
import { generateId, hashPassword, signSession, verifyPassword } from '../auth/crypto.js';
import { SESSION_COOKIE_NAME } from '../auth/middleware.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/auth/register', async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!name || !EMAIL_RE.test(email) || password.length < 6) {
      return reply.status(422).send({ error: 'invalid_request' });
    }

    const existing = await app.db.query('SELECT id FROM users WHERE LOWER(email) = $1', [email]);
    if (existing.rowCount && existing.rowCount > 0) {
      return reply.status(409).send({ error: 'email_already_exists' });
    }

    const id = generateId('usr');
    const passwordHash = hashPassword(password);

    await app.db.query(
      'INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)',
      [id, name, email, passwordHash, 'participant']
    );

    const token = signSession(
      { userId: id, name, email, role: 'participant' },
      app.sessionSecret
    );
    reply.setCookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/'
    });

    return reply.status(201).send({
      user: { id, name, email, role: 'participant' }
    });
  });

  app.post('/api/auth/login', async (request, reply) => {
    const body = (request.body ?? {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      return reply.status(401).send({ error: 'invalid_credentials' });
    }

    const result = await app.db.query<{
      id: string;
      name: string;
      email: string;
      password_hash: string;
      role: 'organizer' | 'participant';
    }>('SELECT id, name, email, password_hash, role FROM users WHERE LOWER(email) = $1', [email]);

    const user = result.rows[0];
    if (!user || !verifyPassword(password, user.password_hash)) {
      return reply.status(401).send({ error: 'invalid_credentials' });
    }

    const token = signSession(
      { userId: user.id, name: user.name, email: user.email, role: user.role },
      app.sessionSecret
    );
    reply.setCookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/'
    });

    return reply.status(200).send({
      user: { id: user.id, name: user.name, email: user.email, role: user.role }
    });
  });

  app.post('/api/auth/logout', async (_request, reply) => {
    reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    return reply.status(200).send({ ok: true });
  });

  app.get('/api/auth/me', async (request, reply) => {
    return reply.status(200).send({ user: request.user });
  });
}
