import pg from 'pg';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

const { Pool, types } = pg;

// Return DATE (OID 1082) as raw 'YYYY-MM-DD' string to prevent timezone shifts
types.setTypeParser(1082, (val) => val);

// Parse INT8/BIGINT (OID 20) into safe JS integer for integer paise values
types.setTypeParser(20, (val) => {
  if (val === null) return null;
  const num = Number(val);
  return Number.isSafeInteger(num) ? num : val;
});

let poolInstance = null;

export function getPool() {
  if (!poolInstance) {
    if (!env.DATABASE_URL) {
      throw new Error('DATABASE_URL is not configured.');
    }
    poolInstance = new Pool({
      connectionString: env.DATABASE_URL,
      ssl: env.DATABASE_SSL ? { rejectUnauthorized: false } : false,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000
    });

    poolInstance.on('error', (err) => {
      logger.error('Unexpected PostgreSQL pool error', { error: err.message });
    });
  }
  return poolInstance;
}

export async function query(text, params = []) {
  const pool = getPool();
  return pool.query(text, params);
}

export async function withTransaction(fn) {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      logger.error('Failed to rollback transaction', { error: rollbackErr.message });
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function checkDatabaseHealth() {
  const pool = getPool();
  await pool.query('SELECT 1');
  return true;
}

export async function closePool() {
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
  }
}
