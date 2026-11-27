import { createRequire } from 'node:module';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import app from '../backend/src/app.js';
import { query } from '../backend/src/db/pool.js';
import {
  isDbConfiguredForTests,
  loginAs,
  resetAndSeedTestDatabase,
  setupTestDatabase,
  teardownTestDatabase
} from './helpers/testDb.js';

const require = createRequire(import.meta.url);
const PDFDocument = require('../backend/node_modules/pdfkit');

function createPdfBuffer(drawFn) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    drawFn(doc);
    doc.end();
  });
}

const runDbTests = isDbConfiguredForTests();

function validPO(poNumber, overrides = {}) {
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

describe.skipIf(!runDbTests)('PO Status Workflow, Validation & Audit Trail', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await resetAndSeedTestDatabase();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('rejects duplicate PO numbers with HTTP 409', async () => {
    const c1 = await loginAs('creator1');
    const c2 = await loginAs('creator2');

    const first = await request(app)
      .post('/api/pos')
      .set('Authorization', `Bearer ${c1.token}`)
      .send(validPO('PO-2026-001'));
    expect(first.status).toBe(201);

    const dup = await request(app)
      .post('/api/pos')
      .set('Authorization', `Bearer ${c2.token}`)
      .send(validPO('PO-2026-001'));
    expect(dup.status).toBe(409);
  });

  it('blocks submission on missing fields, invalid quantity, line mismatch, and PO total mismatch', async () => {
    const c1 = await loginAs('creator1');

    // Missing fields
    const missingRes = await request(app)
      .post('/api/pos')
      .set('Authorization', `Bearer ${c1.token}`)
      .send({ po_number: '', vendor_name: '', po_date: '', po_total_paise: 0, submit: true });
    expect(missingRes.status).toBe(400);

    // Invalid quantity
    const badQtyRes = await request(app)
      .post('/api/pos')
      .set('Authorization', `Bearer ${c1.token}`)
      .send(
        validPO('PO-2026-301', {
          submit: true,
          line_items: [
            {
              sku: 'MC-001',
              description: 'Body Wash',
              quantity: 0,
              unit_price_paise: 12000,
              line_total_paise: 6000000,
              sort_order: 0
            }
          ]
        })
      );
    expect(badQtyRes.status).toBe(400);

    // Line total mismatch
    const lineMismatch = await request(app)
      .post('/api/pos')
      .set('Authorization', `Bearer ${c1.token}`)
      .send(
        validPO('PO-2026-302', {
          submit: true,
          po_total_paise: 5000000,
          line_items: [
            {
              sku: 'MC-001',
              description: 'Body Wash',
              quantity: 500,
              unit_price_paise: 12000,
              line_total_paise: 5000000,
              sort_order: 0
            }
          ]
        })
      );
    expect(lineMismatch.status).toBe(400);

    // PO total mismatch (saved as DRAFT, blocked on submit)
    const draftMismatch = await request(app)
      .post('/api/pos')
      .set('Authorization', `Bearer ${c1.token}`)
      .send(validPO('PO-2026-003', { po_total_paise: 14250000 }));
    expect(draftMismatch.status).toBe(201);
    const mismatchId = draftMismatch.body.purchase_order.id;

    const submitMismatch = await request(app)
      .post(`/api/pos/${mismatchId}/submit`)
      .set('Authorization', `Bearer ${c1.token}`);
    expect(submitMismatch.status).toBe(400);
  });

  it('enforces DRAFT -> SUBMITTED -> REJECTED (reason required) -> edit & resubmit -> APPROVED and prevents double approval', async () => {
    const c1 = await loginAs('creator1');
    const a1 = await loginAs('approver1');

    // Create DRAFT
    const draftRes = await request(app)
      .post('/api/pos')
      .set('Authorization', `Bearer ${c1.token}`)
      .send(validPO('PO-2026-400'));
    expect(draftRes.status).toBe(201);
    const poId = draftRes.body.purchase_order.id;

    // Cannot approve a DRAFT PO (409)
    const approveDraft = await request(app)
      .post(`/api/pos/${poId}/approve`)
      .set('Authorization', `Bearer ${a1.token}`)
      .send({});
    expect(approveDraft.status).toBe(409);

    // Submit DRAFT -> SUBMITTED
    const submitRes = await request(app)
      .post(`/api/pos/${poId}/submit`)
      .set('Authorization', `Bearer ${c1.token}`);
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.purchase_order.status).toBe('SUBMITTED');

    // Creator cannot edit SUBMITTED PO (409)
    const editSubmitted = await request(app)
      .put(`/api/pos/${poId}`)
      .set('Authorization', `Bearer ${c1.token}`)
      .send(validPO('PO-2026-400'));
    expect(editSubmitted.status).toBe(409);

    // Reject without reason -> 400
    const rejectNoReason = await request(app)
      .post(`/api/pos/${poId}/reject`)
      .set('Authorization', `Bearer ${a1.token}`)
      .send({ reason: '   ' });
    expect(rejectNoReason.status).toBe(400);

    // Reject with reason -> REJECTED
    const rejectOk = await request(app)
      .post(`/api/pos/${poId}/reject`)
      .set('Authorization', `Bearer ${a1.token}`)
      .send({ reason: 'Incorrect vendor address' });
    expect(rejectOk.status).toBe(200);
    expect(rejectOk.body.purchase_order.status).toBe('REJECTED');

    // Creator edits rejected PO and resubmits -> SUBMITTED
    const editRejected = await request(app)
      .put(`/api/pos/${poId}`)
      .set('Authorization', `Bearer ${c1.token}`)
      .send(validPO('PO-2026-400', { vendor_name: 'ABC Industries Pvt Ltd' }));
    expect(editRejected.status).toBe(200);

    const resubmitRes = await request(app)
      .post(`/api/pos/${poId}/submit`)
      .set('Authorization', `Bearer ${c1.token}`);
    expect(resubmitRes.status).toBe(200);
    expect(resubmitRes.body.purchase_order.status).toBe('SUBMITTED');

    // Valid approval -> APPROVED
    const approveOk = await request(app)
      .post(`/api/pos/${poId}/approve`)
      .set('Authorization', `Bearer ${a1.token}`)
      .send({ remark: 'Verified and approved' });
    expect(approveOk.status).toBe(200);
    expect(approveOk.body.purchase_order.status).toBe('APPROVED');

    // Second approval on APPROVED PO -> 409
    const secondApprove = await request(app)
      .post(`/api/pos/${poId}/approve`)
      .set('Authorization', `Bearer ${a1.token}`)
      .send({});
    expect(secondApprove.status).toBe(409);

    // Verify complete append-only action history
    const historyRes = await request(app)
      .get(`/api/pos/${poId}/history`)
      .set('Authorization', `Bearer ${c1.token}`);
    expect(historyRes.status).toBe(200);
    const actions = historyRes.body.history.map((h) => h.action);
    expect(actions).toEqual(['CREATE', 'SUBMIT', 'REJECT', 'UPDATE', 'RESUBMIT', 'APPROVE']);

    // Verify action_history trigger blocks UPDATE/DELETE
    await expect(
      query(`DELETE FROM action_history WHERE po_id = $1`, [poId])
    ).rejects.toThrow();
  });

  it('handles POST /api/pdf/extract for digital, duplicate detection, and non-PDF rejection', async () => {
    const c1 = await loginAs('creator1');

    // Create PO-2026-001 first to test duplicate detection during PDF extraction
    await request(app)
      .post('/api/pos')
      .set('Authorization', `Bearer ${c1.token}`)
      .send(validPO('PO-2026-001'));

    const pdfBuf = await createPdfBuffer((doc) => {
      doc.font('Courier').fontSize(11);
      doc.text('PURCHASE ORDER');
      doc.text('PO Number : PO-2026-001        PO Date : 15-11-2026');
      doc.text('Vendor : ABC Industries');
      doc.text('SKU      Description                 Qty    Unit Price    Amount');
      doc.text('MC-001   Body Wash 200ml             500    Rs. 120.00    Rs. 60,000.00');
      doc.text('PO TOTAL : Rs. 60,000.00');
    });

    const extractRes = await request(app)
      .post('/api/pdf/extract')
      .set('Authorization', `Bearer ${c1.token}`)
      .attach('file', pdfBuf, 'sample_3_resent.pdf');

    expect(extractRes.status).toBe(200);
    expect(extractRes.body.readable).toBe(true);
    expect(extractRes.body.duplicate_detected).toBe(true);
    expect(extractRes.body.extracted.po_number).toBe('PO-2026-001');

    // Reject non-PDF upload
    const badFileRes = await request(app)
      .post('/api/pdf/extract')
      .set('Authorization', `Bearer ${c1.token}`)
      .attach('file', Buffer.from('not a pdf'), 'notes.txt');
    expect(badFileRes.status).toBe(400);
  });
});
