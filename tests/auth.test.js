import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../backend/src/app.js';
import * as poolModule from '../backend/src/db/pool.js';
import {
  isDbConfiguredForTests,
  loginAs,
  resetAndSeedTestDatabase,
  setupTestDatabase,
  teardownTestDatabase
} from './helpers/testDb.js';

const runDbTests = isDbConfiguredForTests();

describe.skipIf(!runDbTests)('Authentication & Health API', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetAndSeedTestDatabase();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('returns 200 on /health when PostgreSQL is reachable', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
  });

  it('returns 503 on /health when PostgreSQL is unreachable', async () => {
    const spy = vi
      .spyOn(poolModule, 'checkDatabaseHealth')
      .mockRejectedValueOnce(new Error('Connection refused'));
    const res = await request(app).get('/health');
    expect(res.status).toBe(503);
    expect(res.body.status).toBe('error');
    expect(res.body.database).toBe('unreachable');
    spy.mockRestore();
  });

  it('logs in all four demo users with valid credentials and returns JWT + DB roles (200)', async () => {
    for (const username of ['creator1', 'creator2', 'approver1', 'lead1']) {
      const data = await loginAs(username);
      expect(data.token).toBeTruthy();
      expect(data.user.username).toBe(username);

      const meRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${data.token}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.user.username).toBe(username);
    }
  });

  it('logs in using email address as well as username', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ identifier: 'creator1@pepbrands.in', password: 'Mcaffeine@Creator1' });
    expect(res.status).toBe(200);
    expect(res.body.user.username).toBe('creator1');
  });

  it('rejects invalid password with 401', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ identifier: 'creator1', password: 'WrongPassword!' });
    expect(res.status).toBe(401);
  });

  it('rejects missing or malformed JWT token with 401', async () => {
    const resMissing = await request(app).get('/api/pos');
    expect(resMissing.status).toBe(401);

    const resInvalid = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer not.a.valid.jwt');
    expect(resInvalid.status).toBe(401);
  });

  it('supports POST /api/auth/logout for authenticated user', async () => {
    const { token } = await loginAs('creator1');
    const res = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
  });
});
