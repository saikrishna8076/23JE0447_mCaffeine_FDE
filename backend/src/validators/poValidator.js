import { z } from 'zod';
import { parseDateToISO } from '../utils/date.js';
import { formatPaiseToINR, parseCurrencyToPaise } from '../utils/money.js';

export const PAISE_TOLERANCE = 100; // ₹1.00 = 100 paise

export const loginSchema = z.object({
  identifier: z.string().trim().min(1).optional(),
  username: z.string().trim().min(1).optional(),
  email: z.string().trim().min(1).optional(),
  password: z.string().min(1, 'Password is required')
}).refine((data) => Boolean(data.identifier || data.username || data.email), {
  message: 'Username or email is required',
  path: ['identifier']
});

export const rejectSchema = z.object({
  reason: z.string().trim().min(1, 'A rejection reason is required')
});

/**
 * Resolves a monetary field from either integer paise (`*_paise` or integer) or currency string.
 */
export function resolvePaiseAmount(paiseVal, rawVal) {
  if (paiseVal !== undefined && paiseVal !== null && paiseVal !== '') {
    const num = Number(paiseVal);
    if (Number.isInteger(num) && Number.isSafeInteger(num)) {
      return num;
    }
    return null;
  }
  if (rawVal === undefined || rawVal === null || rawVal === '') return null;
  if (typeof rawVal === 'number') {
    return Number.isInteger(rawVal) && Number.isSafeInteger(rawVal) ? rawVal : null;
  }
  return parseCurrencyToPaise(String(rawVal));
}

export function normalizePOPayload(body) {
  const poNumber = typeof body.po_number === 'string' ? body.po_number.trim() : '';
  const rawDate = typeof body.po_date === 'string' ? body.po_date.trim() : '';
  const poDate = parseDateToISO(rawDate);
  const vendorName = typeof body.vendor_name === 'string' ? body.vendor_name.trim() : '';
  const poTotal = resolvePaiseAmount(body.po_total_paise, body.po_total);
  const pdfUrl = typeof body.pdf_url === 'string' && body.pdf_url.trim() ? body.pdf_url.trim() : null;
  const extractionMethod =
    body.extraction_method === 'text_layer' ||
    body.extraction_method === 'manual' ||
    body.extraction_method === 'ocr'
      ? body.extraction_method
      : 'manual';

  const rawItems = Array.isArray(body.line_items) ? body.line_items : [];
  const lineItems = rawItems.map((item, idx) => {
    const qtyNum = Number(item?.quantity);
    const unitPrice = resolvePaiseAmount(item?.unit_price_paise, item?.unit_price);
    const lineTotal = resolvePaiseAmount(item?.line_total_paise, item?.line_total);
    return {
      sku: typeof item?.sku === 'string' ? item.sku.trim() : '',
      description: typeof item?.description === 'string' ? item.description.trim() : '',
      quantity: qtyNum,
      unit_price: unitPrice,
      line_total: lineTotal,
      sort_order: Number.isInteger(item?.sort_order) ? item.sort_order : idx
    };
  });

  return {
    po_number: poNumber,
    po_date: poDate,
    raw_po_date: rawDate,
    vendor_name: vendorName,
    po_total: poTotal,
    pdf_url: pdfUrl,
    extraction_method: extractionMethod,
    line_items: lineItems
  };
}

/**
 * Runs all server-side validation checks on a normalized PO payload.
 * Never silently alters numbers.
 */
export function validatePOBusinessRules(po, options = { requirePositiveTotal: true }) {
  const errors = [];
  const warnings = [];
  const fieldErrors = {};

  // Check 1: Required fields
  const missingFields = [];
  if (!po.po_number) {
    missingFields.push('po_number');
    fieldErrors.po_number = 'PO number is required.';
  }
  if (!po.po_date) {
    missingFields.push('po_date');
    fieldErrors.po_date = po.raw_po_date
      ? 'PO date must be a valid date (YYYY-MM-DD or DD-MM-YYYY).'
      : 'PO date is required.';
  }
  if (!po.vendor_name) {
    missingFields.push('vendor_name');
    fieldErrors.vendor_name = 'Vendor name is required.';
  }
  if (po.po_total === null || po.po_total === undefined || (options.requirePositiveTotal && po.po_total <= 0)) {
    missingFields.push('po_total');
    fieldErrors.po_total = 'Valid positive PO total is required.';
  }

  if (missingFields.length > 0) {
    errors.push({
      check: 'required_fields',
      message: `Missing or invalid required fields: ${missingFields.join(', ')}.`,
      fields: missingFields
    });
  }

  // Check 2 & Check 4: Line item numeric validity and line maths (qty * unit_price = line_total within ₹1)
  const lineIssues = [];
  let sumLineTotals = 0;

  po.line_items.forEach((item, idx) => {
    const rowNum = idx + 1;
    if (!item.sku) {
      lineIssues.push({ row: idx, field: 'sku', message: `Row ${rowNum}: SKU is required.` });
    }
    if (!item.description) {
      lineIssues.push({ row: idx, field: 'description', message: `Row ${rowNum}: Description is required.` });
    }
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      lineIssues.push({
        row: idx,
        field: 'quantity',
        message: `Row ${rowNum}: Quantity must be a positive integer.`
      });
    }
    if (!Number.isInteger(item.unit_price) || item.unit_price <= 0) {
      lineIssues.push({
        row: idx,
        field: 'unit_price',
        message: `Row ${rowNum}: Unit price must be greater than zero.`
      });
    }
    if (!Number.isInteger(item.line_total) || item.line_total <= 0) {
      lineIssues.push({
        row: idx,
        field: 'line_total',
        message: `Row ${rowNum}: Line total must be greater than zero.`
      });
    } else {
      sumLineTotals += item.line_total;
    }

    if (
      Number.isInteger(item.quantity) &&
      item.quantity > 0 &&
      Number.isInteger(item.unit_price) &&
      item.unit_price > 0 &&
      Number.isInteger(item.line_total) &&
      item.line_total > 0
    ) {
      const expectedLineTotal = item.quantity * item.unit_price;
      const diff = Math.abs(expectedLineTotal - item.line_total);
      if (diff > PAISE_TOLERANCE) {
        lineIssues.push({
          row: idx,
          field: 'line_total',
          message: `Row ${rowNum} (${item.sku || 'item'}): ${item.quantity} × ${formatPaiseToINR(
            item.unit_price
          )} = ${formatPaiseToINR(expectedLineTotal)}, but line total is ${formatPaiseToINR(
            item.line_total
          )}.`
        });
      }
    }
  });

  if (lineIssues.length > 0) {
    errors.push({
      check: 'line_items',
      message: lineIssues[0].message,
      items: lineIssues
    });
  }

  // Check 5: PO maths (sum of line totals = PO total within ₹1)
  let poMathsStatus = 'PASS';
  let poMathsMessage = 'Sum of line totals matches PO total.';

  if (po.line_items.length === 0) {
    poMathsStatus = 'NOT_CHECKED';
    poMathsMessage = 'Line items not checked';
    warnings.push({
      check: 'po_maths',
      message: 'Line items not checked (no line items present).'
    });
  } else if (Number.isInteger(po.po_total)) {
    const diff = Math.abs(sumLineTotals - po.po_total);
    if (diff > PAISE_TOLERANCE) {
      poMathsStatus = 'FAIL';
      poMathsMessage = `Line items total (${formatPaiseToINR(
        sumLineTotals
      )}) does not match printed PO total (${formatPaiseToINR(po.po_total)}).`;
      fieldErrors.po_total = poMathsMessage;
      errors.push({
        check: 'po_maths',
        message: poMathsMessage,
        calculated_total: sumLineTotals,
        document_total: po.po_total
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    fieldErrors,
    lineIssues,
    checks: {
      required_fields: {
        status: missingFields.length === 0 ? 'PASS' : 'FAIL',
        missing: missingFields
      },
      valid_numbers: {
        status: lineIssues.some((i) => i.field !== 'line_total' || i.message.includes('greater than zero'))
          ? 'FAIL'
          : 'PASS'
      },
      line_maths: {
        status: lineIssues.some((i) => i.message.includes('×')) ? 'FAIL' : po.line_items.length === 0 ? 'NOT_CHECKED' : 'PASS'
      },
      po_maths: {
        status: poMathsStatus,
        message: poMathsMessage,
        calculated_total: sumLineTotals,
        document_total: po.po_total ?? null,
        totals_match: poMathsStatus === 'PASS'
      }
    }
  };
}
