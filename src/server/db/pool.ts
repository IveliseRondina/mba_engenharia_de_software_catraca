import { Pool } from 'pg';

const DEFAULT_DB_URL = 'postgres://catraca:catraca@localhost:5432/catraca';

export function createPool(connectionString?: string): Pool {
  return new Pool({
    connectionString: connectionString ?? process.env.DATABASE_URL ?? DEFAULT_DB_URL,
    max: 20
  });
}

export const pool = createPool();
