import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closePool, getPool } from './pool.js';
import { logger } from '../utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function initDatabase() {
  const schemaPath = path.resolve(__dirname, '../../../database/schema.sql');
  const sql = await fs.readFile(schemaPath, 'utf8');
  const pool = getPool();
  await pool.query(sql);
  logger.info('Database schema initialized successfully');
}

initDatabase()
  .catch((err) => {
    logger.error('Database initialization failed', { error: err.message });
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
