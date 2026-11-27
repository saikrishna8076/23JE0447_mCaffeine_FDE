import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../backend/src/app.js';
import {
  isDbConfiguredForTests,
  loginAs,
  resetAndSeedTestDatabase,
  setupTestDatabase,
  teardownTestDatabase
} from './helpers/testDb.js';

const runDbTests = isDbConfiguredForTests();

function samplePOPayload(poNumber, overrides = {}) {
  return {
    po_number: poNumber,
    po_date: '2026-11-15',
    vendor_name: 'ABC Industries',
    po_total_paise: 12450000,
    extraction_method: 'manual',
    line_items: [
      {
        sku: 'MC-001',
        description: 'Body Wash 200ml',
        quantity: 500,
        unit_price_paise: 12000,
        line_total_paise: 6000000,
        sort_order: 0
      },
      {
        sku: 'MC-014',
        description: 'Coffee Face Scrub 100g',
        quantity: 300,
        unit_price_paise: 9500,
        line_total_paise: 2850000,
        sort_order: 1
      },
      {
        sku: 'HY-203',
        description: 'Sunscreen SPF50 50ml',
        quantity: 200,
        unit_price_paise: 18000,
        line_total_paise: 3600000,
        sort_order: 2
      }
    ],
    ...overrides
  };
}

describe.skipIf(!runDbTests)('RBAC & Ownership Enforcement', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetAndSeedTestDatabase();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('allows creator to access own PO, but blocks creator1 from accessing creator2 PO (403)', async () => {
    const c1 = await loginAs('creator1');
    const c2 = await loginAs('creator2');

    const createRes = await request(app)
      .post('/api/pos')
      .set('Authorization', `Bearer ${c2.token}`)
      .send(samplePOPayload('PO-2026-201'));
    expect(createRes.status).toBe(201);
    const c2PoId = createRes.body.purchase_order.id;

    // creator2 can access own PO
    const ownRes = await request(app)
      .get(`/api/pos/${c2PoId}`)
      .set('Authorization', `Bearer ${c2.token}`);
    expect(ownRes.status).toBe(200);

    // creator1 cannot view or edit creator2's PO
    const forbiddenView = await request(app)
      .get(`/api/pos/${c2PoId}`)
      .set('Authorization', `Bearer ${c1.token}`);
    expect(forbiddenView.status).toBe(403);

    const forbiddenEdit = await request(app)
      .put(`/api/pos/${c2PoId}`)
      .set('Authorization', `Bearer ${c1.token}`)
      .send(samplePOPayload('PO-2026-201'));
    expect(forbiddenEdit.status).toBe(403);
  });

  it('blocks Creators from approving or rejecting POs (403)', async () => {
    const c1 = await loginAs('creator1');
    const c2 = await loginAs('creator2');

    const createRes = await request(app)
      .post('/api/pos')
      .set('Authorization', `Bearer ${c1.token}`)
      .send(samplePOPayload('PO-2026-202', { submit: true }));
    expect(createRes.status).toBe(201);
    const poId = createRes.body.purchase_order.id;

    const c2Approve = await request(app)
      .post(`/api/pos/${poId}/approve`)
      .set('Authorization', `Bearer ${c2.token}`)
      .send({});
    expect(c2Approve.status).toBe(403);

    const c2Reject = await request(app)
      .post(`/api/pos/${poId}/reject`)
      .set('Authorization', `Bearer ${c2.token}`)
      .send({ reason: 'Not allowed' });
    expect(c2Reject.status).toBe(403);
  });

  it('blocks Approver-only user from creating or editing POs (403)', async () => {
    const c1 = await loginAs('creator1');
    const a1 = await loginAs('approver1');

    const approverCreate = await request(app)
      .post('/api/pos')
      .set('Authorization', `Bearer ${a1.token}`)
      .send(samplePOPayload('PO-2026-203'));
    expect(approverCreate.status).toBe(403);

    const c1Create = await request(app)
      .post('/api/pos')
      .set('Authorization', `Bearer ${c1.token}`)
      .send(samplePOPayload('PO-2026-204', { submit: true }));
    const poId = c1Create.body.purchase_order.id;

    const approverEdit = await request(app)
      .put(`/api/pos/${poId}`)
      .set('Authorization', `Bearer ${a1.token}`)
      .send(samplePOPayload('PO-2026-204'));
    expect(approverEdit.status).toBe(403);
  });

  it('blocks lead1 from approving/rejecting their own PO (403), while allowing approval of creator1 PO', async () => {
    const lead = await loginAs('lead1');
    const c1 = await loginAs('creator1');

    // lead1 creates & submits their own PO
    const leadPoRes = await request(app)
      .post('/api/pos')
      .set('Authorization', `Bearer ${lead.token}`)
      .send(samplePOPayload('PO-2026-205', { submit: true }));
    expect(leadPoRes.status).toBe(201);
    const leadPoId = leadPoRes.body.purchase_order.id;

    const selfApprove = await request(app)
      .post(`/api/pos/${leadPoId}/approve`)
      .set('Authorization', `Bearer ${lead.token}`)
      .send({});
    expect(selfApprove.status).toBe(403);

    const selfReject = await request(app)
      .post(`/api/pos/${leadPoId}/reject`)
      .set('Authorization', `Bearer ${lead.token}`)
      .send({ reason: 'Self reject test' });
    expect(selfReject.status).toBe(403);

    // creator1 creates & submits a PO -> lead1 CAN approve it
    const c1PoRes = await request(app)
      .post('/api/pos')
      .set('Authorization', `Bearer ${c1.token}`)
      .send(samplePOPayload('PO-2026-206', { submit: true }));
    expect(c1PoRes.status).toBe(201);
    const c1PoId = c1PoRes.body.purchase_order.id;

    const leadApproveOther = await request(app)
      .post(`/api/pos/${c1PoId}/approve`)
      .set('Authorization', `Bearer ${lead.token}`)
      .send({ remark: 'Approved by lead1' });
    expect(leadApproveOther.status).toBe(200);
    expect(leadApproveOther.body.purchase_order.status).toBe('APPROVED');
  });
});
