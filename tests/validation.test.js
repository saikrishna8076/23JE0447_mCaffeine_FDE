import { describe, expect, it } from 'vitest';
import { parseDateToISO } from '../backend/src/utils/date.js';
import { formatPaiseToINR, parseCurrencyToPaise } from '../backend/src/utils/money.js';
import { normalizePOPayload, validatePOBusinessRules } from '../backend/src/validators/poValidator.js';

describe('Currency, Date & Business Rules Validation', () => {
  it('parses all required Indian currency formats to exact integer paise', () => {
    expect(parseCurrencyToPaise('₹1,24,500.00')).toBe(12450000);
    expect(parseCurrencyToPaise('Rs. 124500')).toBe(12450000);
    expect(parseCurrencyToPaise('INR 1,24,500')).toBe(12450000);
    expect(parseCurrencyToPaise('124,500')).toBe(12450000);
    expect(parseCurrencyToPaise('95.5')).toBe(9550);
    expect(parseCurrencyToPaise('-100')).toBeNull();
    expect(formatPaiseToINR(12450000)).toBe('₹1,24,500.00');
  });

  it('normalizes supported DD-MM-YYYY date variations to ISO YYYY-MM-DD', () => {
    expect(parseDateToISO('15-11-2026')).toBe('2026-11-15');
    expect(parseDateToISO('15/11/2026')).toBe('2026-11-15');
    expect(parseDateToISO('15.11.2026')).toBe('2026-11-15');
    expect(parseDateToISO('15 Nov 2026')).toBe('2026-11-15');
    expect(parseDateToISO('2026-11-15')).toBe('2026-11-15');
    expect(parseDateToISO('31-02-2026')).toBeNull();
  });

  it('rejects missing required fields and invalid quantities', () => {
    const normalized = normalizePOPayload({
      po_number: '',
      po_date: 'bad-date',
      vendor_name: '',
      po_total: '',
      line_items: [
        { sku: 'MC-1', description: 'Scrub', quantity: 0, unit_price: '100', line_total: '100' }
      ]
    });
    const report = validatePOBusinessRules(normalized);
    expect(report.valid).toBe(false);
    expect(report.checks.required_fields.status).toBe('FAIL');
    expect(report.checks.required_fields.missing).toEqual([
      'po_number',
      'po_date',
      'vendor_name',
      'po_total'
    ]);
    expect(report.lineIssues.some((i) => i.field === 'quantity')).toBe(true);
  });

  it('flags line maths mismatch beyond ₹1 tolerance', () => {
    const normalized = normalizePOPayload({
      po_number: 'PO-2026-010',
      po_date: '15-11-2026',
      vendor_name: 'ABC Industries',
      po_total: '₹60,000.00',
      line_items: [
        {
          sku: 'MC-001',
          description: 'Body Wash',
          quantity: 500,
          unit_price: '120.00',
          line_total: '59000.00'
        }
      ]
    });
    const report = validatePOBusinessRules(normalized);
    expect(report.valid).toBe(false);
    expect(report.checks.line_maths.status).toBe('FAIL');
  });

  it('flags PO total mismatch while allowing ₹1 tolerance', () => {
    const mismatch = normalizePOPayload({
      po_number: 'PO-2026-003',
      po_date: '15-11-2026',
      vendor_name: 'ABC Industries',
      po_total: '₹1,42,500.00',
      line_items: [
        { sku: 'MC-001', description: 'Body Wash', quantity: 500, unit_price: '120.00', line_total: '60000.00' },
        { sku: 'MC-014', description: 'Face Scrub', quantity: 300, unit_price: '95.00', line_total: '28500.00' },
        { sku: 'HY-203', description: 'Sunscreen', quantity: 200, unit_price: '180.00', line_total: '36000.00' }
      ]
    });
    const mismatchReport = validatePOBusinessRules(mismatch);
    expect(mismatchReport.valid).toBe(false);
    expect(mismatchReport.checks.po_maths.status).toBe('FAIL');
    expect(mismatchReport.checks.po_maths.calculated_total).toBe(12450000);
    expect(mismatchReport.checks.po_maths.document_total).toBe(14250000);

    const withinOneRupee = normalizePOPayload({
      po_number: 'PO-2026-011',
      po_date: '15-11-2026',
      vendor_name: 'ABC Industries',
      po_total: '₹1,24,501.00',
      line_items: [
        { sku: 'MC-001', description: 'Body Wash', quantity: 500, unit_price: '120.00', line_total: '60000.00' },
        { sku: 'MC-014', description: 'Face Scrub', quantity: 300, unit_price: '95.00', line_total: '28500.00' },
        { sku: 'HY-203', description: 'Sunscreen', quantity: 200, unit_price: '180.00', line_total: '36000.00' }
      ]
    });
    const okReport = validatePOBusinessRules(withinOneRupee);
    expect(okReport.valid).toBe(true);
    expect(okReport.checks.po_maths.status).toBe('PASS');
  });

  it('reports "Line items not checked" when no line items are provided', () => {
    const noItems = normalizePOPayload({
      po_number: 'PO-2026-012',
      po_date: '15-11-2026',
      vendor_name: 'ABC Industries',
      po_total: '₹10,000.00',
      line_items: []
    });
    const report = validatePOBusinessRules(noItems);
    expect(report.valid).toBe(true);
    expect(report.checks.po_maths.status).toBe('NOT_CHECKED');
    expect(report.checks.po_maths.message).toBe('Line items not checked');
  });
});
