import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import app from '../../backend/src/app.js';
import { closePool, getPool, query } from '../../backend/src/db/pool.js';
import { DEMO_USERS, seedUsers } from '../../backend/src/db/seed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function isDbConfiguredForTests() {
  return Boolean(process.env.TEST_DATABASE_URL);
}

export async function setupTestDatabase() {
    if (
    process.env.NODE_ENV !== 'test' ||
    !process.env.TEST_DATABASE_URL ||
    (
      process.env.TEST_DATABASE_URL === process.env.DATABASE_URL &&
      process.env.ALLOW_DESTRUCTIVE_TESTS !== 'true'
    )
  ) {
    throw new Error(
      'A separate test database or explicit permission is required.'
    );
  }
  const schemaPath = path.resolve(__dirname, '../../database/schema.sql');
  const sql = await fs.readFile(schemaPath, 'utf8');
  const pool = getPool();
  await pool.query(sql);
}

export async function resetAndSeedTestDatabase() {
  const pool = getPool();
  await pool.query('TRUNCATE TABLE action_history, line_items, purchase_orders, users RESTART IDENTITY CASCADE');
  await seedUsers(pool);
}

export async function teardownTestDatabase() {
  await closePool();
}

export async function loginAs(username) {
  const userDef = DEMO_USERS.find((u) => u.username === username);
  if (!userDef) throw new Error(`Unknown demo user: ${username}`);
  const res = await request(app)
    .post('/api/auth/login')
    .send({ identifier: userDef.username, password: userDef.password });
  if (res.status !== 200) {
    throw new Error(`Failed login for ${username}: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body;
}

export async function getUserIdByUsername(username) {
  const { rows } = await query('SELECT id FROM users WHERE username = $1', [username]);
  return rows[0]?.id;
}
