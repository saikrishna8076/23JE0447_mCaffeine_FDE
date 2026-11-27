import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import {
  UNREADABLE_PDF_MESSAGE,
  assessTextReadability,
  extractPOFromPdfBuffer
} from '../backend/src/services/pdfExtractor.js';

const require = createRequire(import.meta.url);
const PDFDocument = require('../backend/node_modules/pdfkit');

function createPdfBuffer(drawFn) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40 });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    drawFn(doc);
    doc.end();
  });
}

describe('PDF Extraction Engine (L1 & L2 + Garbled Detection)', () => {
  it('extracts L1 headers and L2 line items from a clean 5-item digital PO totaling ₹2,54,200', async () => {
    const buf = await createPdfBuffer((doc) => {
      doc.font('Courier').fontSize(11);
      doc.text('PEP BRANDS PVT. LTD.');
      doc.text('PURCHASE ORDER');
      doc.moveDown(0.5);
      doc.text('PO Number : PO-2026-001        PO Date : 15-11-2026');
      doc.text('Vendor    : ABC Industries');
      doc.text('            Plot 14, Industrial Area, Pune');
      doc.moveDown(0.5);
      doc.text('SKU      Description                 Qty    Unit Price    Amount');
      doc.text('MC-001   Body Wash 200ml             500    Rs. 120.00    Rs. 60,000.00');
      doc.text('MC-014   Coffee Face Scrub 100g      300    Rs. 95.00     Rs. 28,500.00');
      doc.text('HY-203   Sunscreen SPF50 50ml        200    Rs. 180.00    Rs. 36,000.00');
      doc.text('MC-025   Caffeine Under Eye Cream    400    Rs. 210.00    Rs. 84,000.00');
      doc.text('HY-118   Barrier Repair Moisturizer  250    Rs. 182.80    Rs. 45,700.00');
      doc.moveDown(0.5);
      doc.text('PO TOTAL : Rs. 2,54,200.00');
    });

    const result = await extractPOFromPdfBuffer(buf);
    if (!result.readable) {
      throw new Error(`Expected readable=true, got false. Reason: ${result.readability_reason}`);
    }
    expect(result.readable).toBe(true);
    expect(result.extraction_method).toBe('text_layer');
    expect(result.extracted.po_number).toBe('PO-2026-001');
    expect(result.extracted.po_date).toBe('2026-11-15');
    expect(result.extracted.vendor_name).toBe('ABC Industries');
    expect(result.extracted.po_total).toBe(25420000);
    expect(result.extracted.line_items).toHaveLength(5);
    expect(result.validation.valid).toBe(true);
    expect(result.validation.checks.po_maths.totals_match).toBe(true);
  });

  it('extracts mismatch PO and flags difference without altering extracted values', async () => {
    const buf = await createPdfBuffer((doc) => {
      doc.font('Courier').fontSize(11);
      doc.text('PURCHASE ORDER');
      doc.text('Order No. : PO-2026-003        Order Date : 15 Nov 2026');
      doc.text('Vendor : XYZ Packaging Pvt Ltd');
      doc.text('SKU      Description                 Qty    Unit Price    Amount');
      doc.text('MC-001   Body Wash 200ml             500    Rs. 120.00    Rs. 60,000.00');
      doc.text('MC-014   Coffee Face Scrub 100g      300    Rs. 95.00     Rs. 28,500.00');
      doc.text('HY-203   Sunscreen SPF50 50ml        200    Rs. 180.00    Rs. 36,000.00');
      doc.text('Grand Total : INR 1,42,500.00');
    });

    const result = await extractPOFromPdfBuffer(buf);
    if (!result.readable) {
      throw new Error(`Expected readable=true, got false. Reason: ${result.readability_reason}`);
    }
    expect(result.readable).toBe(true);
    expect(result.extracted.po_number).toBe('PO-2026-003');
    expect(result.extracted.po_date).toBe('2026-11-15');
    expect(result.extracted.po_total).toBe(14250000);
    expect(result.validation.valid).toBe(false);
    expect(result.validation.checks.po_maths.status).toBe('FAIL');
    expect(result.validation.checks.po_maths.calculated_total).toBe(12450000);
    expect(result.validation.checks.po_maths.document_total).toBe(14250000);
  });

  it('supports P.O. # label variation, dot dates, and wrapped multi-line descriptions', async () => {
    const buf = await createPdfBuffer((doc) => {
      doc.font('Courier').fontSize(11);
      doc.text('PURCHASE ORDER');
      doc.text('P.O. # : PO-2026-099    Date : 18.11.2026');
      doc.text('Supplier : Himalayan Botanicals');
      doc.text('SKU      Description                 Qty    Unit Price    Amount');
      doc.text('HB-101   Cold Pressed Coffee Oil     100    Rs. 250.00    Rs. 25,000.00');
      doc.text('         100ml Amber Glass Bottle');
      doc.text('PO TOTAL : Rs. 25,000.00');
    });

    const result = await extractPOFromPdfBuffer(buf);
    if (!result.readable) {
      throw new Error(`Expected readable=true, got false. Reason: ${result.readability_reason}`);
    }
    expect(result.readable).toBe(true);
    expect(result.extracted.po_number).toBe('PO-2026-099');
    expect(result.extracted.po_date).toBe('2026-11-18');
    expect(result.extracted.vendor_name).toBe('Himalayan Botanicals');
    expect(result.extracted.line_items).toHaveLength(1);
    expect(result.extracted.line_items[0].description).toContain('Cold Pressed Coffee Oil');
    expect(result.extracted.line_items[0].description).toContain('100ml Amber Glass Bottle');
  });

  it('detects garbled or empty scanned PDFs and returns friendly manual-entry message', async () => {
    const garbledTextCheck = assessTextReadability('xqzpt kjhvf mnbvc rtyui qwlkj zxcvb §¶•ªº ∆∑∏');
    expect(garbledTextCheck.readable).toBe(false);

    const scanLikePdf = await createPdfBuffer((doc) => {
      doc.rect(50, 50, 200, 100).stroke();
    });

    const result = await extractPOFromPdfBuffer(scanLikePdf);
    expect(result.readable).toBe(false);
    expect(result.extraction_method).toBe('manual');
    expect(result.message).toBe(UNREADABLE_PDF_MESSAGE);
    expect(result.extracted.po_number).toBe('');
    expect(result.extracted.line_items).toEqual([]);
  });

  it('handles official sample layouts: two-column Vendor/Delivery row, wrapped MC-027, and exact garbled text', async () => {
    const sample1Buf = await createPdfBuffer((doc) => {
      doc.font('Courier').fontSize(10);
      doc.text('PEP BRANDS PVT. LTD.');
      doc.text('PURCHASE ORDER');
      doc.text('PO Number : PO-2026-001        PO Date : 15-11-2026');
      doc.text('Vendor    : ABC Industries     Delivery : Bhiwandi Warehouse');
      doc.text('SKU      Description                               Qty   Unit Price    Amount');
      doc.text('MC-001   Body Wash 200ml                           500   INR 120.00    INR 60,000.00');
      doc.text('MC-014   Coffee Face Scrub 100g                    300   INR 95.00     INR 28,500.00');
      doc.text('HY-203   Sunscreen SPF50 50ml                      200   INR 180.00    INR 36,000.00');
      doc.text('MC-027   Coffee Body Scrub with Arabica Extract    150   INR 210.00    INR 31,500.00');
      doc.text('         and Walnut Shell 250g');
      doc.text('HY-118   Vitamin C Face Serum 30ml                 400   INR 245.50    INR 98,200.00');
      doc.text('PO TOTAL : INR 2,54,200.00');
      doc.text('Terms: Prices are inclusive of freight.');
    });

    const res1 = await extractPOFromPdfBuffer(sample1Buf);
    expect(res1.readable).toBe(true);
    expect(res1.extracted.po_number).toBe('PO-2026-001');
    expect(res1.extracted.po_date).toBe('2026-11-15');
    expect(res1.extracted.vendor_name).toBe('ABC Industries');
    expect(res1.extracted.po_total).toBe(25420000);
    expect(res1.extracted.line_items).toHaveLength(5);
    expect(res1.extracted.line_items[3].description).toBe(
      'Coffee Body Scrub with Arabica Extract and Walnut Shell 250g'
    );
    expect(res1.validation.valid).toBe(true);

    const garbledSample = [
      '×¸÷ ¿«°×¦¶ U«¿¦®¸÷¿°§¯ ×C±¿§¨°¤¤¦ ¶÷¯°·¨¨¸ «¬¬Y¶',
      '·A÷¤¶T¨© ¯±¶§® ´¸÷ ÷¶©®®«×¶T¦¦ ¯¶»«C »§¬§ ¸¦´©©K¿©¤´',
      '¦§°§×¦X© ±»NA÷ ¶¤§¨ N¶W¸×¿§®',
      'D»¤ ©¬±¸ ®¯·¬ M±©¦ ¯¨¯N¿±¸¦¦¯° ÷©¬ ¯©¨× ´V»¤×«'
    ].join('\n');
    expect(assessTextReadability(garbledSample).readable).toBe(false);
  });
});
