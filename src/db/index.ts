import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _orvexaPgPool: Pool | undefined;
}

function buildPoolConfig(): PoolConfig {
  if (process.env.DATABASE_URL) {
    return {
      connectionString: process.env.DATABASE_URL,
      max: 15,
      connectionTimeoutMillis: 15000,
    };
  }

  return {
    host: process.env.SQL_HOST,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
    max: 15,
    connectionTimeoutMillis: 15000,
  };
}

export function getPool(): Pool {
  if (!global._orvexaPgPool) {
    global._orvexaPgPool = new Pool(buildPoolConfig());
    global._orvexaPgPool.on('error', (err) => {
      console.error('Idle PostgreSQL pool client error:', err);
    });
  }
  return global._orvexaPgPool;
}

export const db = drizzle(getPool(), { schema });
export type Database = typeof db;
