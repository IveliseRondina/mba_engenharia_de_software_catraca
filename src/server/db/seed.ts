import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pool } from 'pg';
import { createPool } from './pool.js';
import { hashPassword } from '../auth/crypto.js';

export const SEED_USERS = [
  {
    id: 'usr_org_a',
    name: 'Organizador A',
    email: 'org-a@catraca.local',
    password: 'orgA123!',
    role: 'organizer' as const
  },
  {
    id: 'usr_org_b',
    name: 'Organizador B',
    email: 'org-b@catraca.local',
    password: 'orgB123!',
    role: 'organizer' as const
  },
  {
    id: 'usr_part_seed',
    name: 'Participante Seed',
    email: 'participante@catraca.local',
    password: 'part123!',
    role: 'participant' as const
  }
];

export async function runSeed(targetPool: Pool): Promise<void> {
  for (const u of SEED_USERS) {
    const passwordHash = hashPassword(u.password);
    await targetPool.query(
      `INSERT INTO users (id, name, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (email) DO UPDATE
       SET name = EXCLUDED.name,
           password_hash = EXCLUDED.password_hash,
           role = EXCLUDED.role`,
      [u.id, u.name, u.email.toLowerCase(), passwordHash, u.role]
    );
  }
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]).replace(/\\/g, '/') ===
    fileURLToPath(import.meta.url).replace(/\\/g, '/');

if (isDirectRun) {
  const p = createPool();
  runSeed(p)
    .then(async () => {
      console.log('[catraca] Seed completed.');
      await p.end();
    })
    .catch(async (err) => {
      console.error('[catraca] Seed failed:', err);
      await p.end();
      process.exit(1);
    });
}
