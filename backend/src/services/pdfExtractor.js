import { createRequire } from 'node:module';
import { parseDateToISO } from '../utils/date.js';
import { parseCurrencyToPaise } from '../utils/money.js';
import { validatePOBusinessRules } from '../validators/poValidator.js';

const require = createRequire(import.meta.url);
// Import internal implementation directly to avoid pdf-parse index.js debug file-read quirk
const pdfParse = require('pdf-parse/lib/pdf-parse.js');

export const UNREADABLE_PDF_MESSAGE =
  'This PDF cannot be read automatically. Please enter the Purchase Order details manually.';

const PO_KEYWORDS = [
  'purchase',
  'order',
  'po',
  'date',
  'vendor',
  'supplier',
  'sku',
  'qty',
  'quantity',
  'price',
  'rate',
  'amount',
  'total',
  'description',
  'inr',
  'rs'
];

/**
 * Custom pdf.js page renderer that reconstructs lines using Y/X coordinates,
 * keeping columns separated cleanly for table parsing.
 */
async function renderPageWithLayout(pageData) {
  const textContent = await pageData.getTextContent({
    normalizeWhitespace: false,
    disableCombineTextItems: false
  });

  const rows = [];
  const Y_TOLERANCE = 3;

  for (const item of textContent.items) {
    if (!item.str || !item.str.trim()) continue;
    const x = item.transform[4];
    const y = item.transform[5];

    let row = rows.find((r) => Math.abs(r.y - y) <= Y_TOLERANCE);
    if (!row) {
      row = { y, items: [] };
      rows.push(row);
    }
    row.items.push({ x, str: item.str, width: item.width || 0 });
  }

  // Sort top-to-bottom (higher Y first in PDF coordinate space)
  rows.sort((a, b) => b.y - a.y);

  const lines = rows.map((row) => {
    row.items.sort((a, b) => a.x - b.x);
    let line = '';
    let prevEnd = null;
    for (const part of row.items) {
      if (prevEnd !== null) {
        const gap = part.x - prevEnd;
        if (gap > 14) {
          line += '  ';
        } else if (gap > 2 && !line.endsWith(' ')) {
          line += ' ';
        }
      }
      line += part.str;
      prevEnd = part.x + (part.width || part.str.length * 4);
    }
    return line.trim();
  });

  return lines.filter(Boolean).join('\n');
}

/**
 * Determines whether extracted PDF text is readable digital text or garbled/scanned.
 */
export function assessTextReadability(rawText) {
  if (!rawText || typeof rawText !== 'string') {
    return { readable: false, reason: 'No text layer present.' };
  }

  const trimmed = rawText.trim();
  const nonWs = trimmed.replace(/\s+/g, '');
  if (nonWs.length < 40) {
    return { readable: false, reason: 'Insufficient text extracted (likely a scanned image).' };
  }

  // Count standard printable ASCII + Rupee symbol vs corrupted/control/mojibake chars
  let standardChars = 0;
  let weirdChars = 0;
  for (const ch of nonWs) {
    const code = ch.charCodeAt(0);
    if ((code >= 33 && code <= 126) || ch === '₹' || ch === '×' || ch === '–' || ch === '—') {
      standardChars += 1;
    } else {
      weirdChars += 1;
    }
  }

  const weirdRatio = weirdChars / nonWs.length;
  if (weirdRatio > 0.15) {
    return { readable: false, reason: 'Text layer contains excessive unreadable characters.' };
  }

  const alphaWords = trimmed.match(/[A-Za-z]{2,}/g) || [];
  if (alphaWords.length < 5) {
    return { readable: false, reason: 'Text layer lacks recognizable words.' };
  }

  // Check vowel plausibility on 4+ letter words (short PO abbreviations like Rs, ml, kg, Pvt, Ltd, HSN often omit vowels)
  const longWords = alphaWords.filter((w) => w.length >= 4);
  if (longWords.length > 0) {
    const vowelLongWords = longWords.filter((w) => /[aeiouyAEIOUY]/.test(w));
    if (vowelLongWords.length / longWords.length < 0.7) {
      return { readable: false, reason: 'Text layer appears garbled (failed word plausibility check).' };
    }
  }

  const lowerWords = new Set(alphaWords.map((w) => w.toLowerCase()));
  const matchedKeywords = PO_KEYWORDS.filter((kw) => lowerWords.has(kw));
  if (matchedKeywords.length < 2) {
    return { readable: false, reason: 'Text layer does not contain recognizable Purchase Order fields.' };
  }

  return { readable: true, reason: 'Digital text layer verified.', matchedKeywords };
}

function extractPoNumber(lines) {
  const fullText = lines.join('\n');
  const patterns = [
    /(?:Purchase\s+Order\s+No\.?|P\.?\s*O\.?\s*Number|PO\s*Number|Order\s*No\.?|P\.?\s*O\.?\s*#|PO\s*No\.?)\s*[:#-]?\s*([A-Z0-9]+(?:[-/][A-Z0-9]+)+|[A-Z0-9]{4,})/i
  ];
  for (const regex of patterns) {
    const match = fullText.match(regex);
    if (match && match[1]) {
      return match[1].trim();
    }
  }
  return '';
}

function extractPoDate(lines) {
  const fullText = lines.join('\n');
  const dateTokenRegex =
    '(?:\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}[-/.]\\d{1,2}[-/.]\\d{4}|\\d{1,2}[\\s-]+[A-Za-z]{3,9}[\\s,-]+\\d{4})';

  const labeledRegex = new RegExp(
    `(?:PO\\s*Date|Order\\s*Date|Date|Dated)\\s*[:\\-]?\\s*(${dateTokenRegex})`,
    'i'
  );
  const labeledMatch = fullText.match(labeledRegex);
  if (labeledMatch && labeledMatch[1]) {
    const parsed = parseDateToISO(labeledMatch[1]);
    if (parsed) return parsed;
  }

  // Fallback: scan lines for any valid date token
  const anyDateMatch = fullText.match(new RegExp(dateTokenRegex, 'i'));
  if (anyDateMatch) {
    const parsed = parseDateToISO(anyDateMatch[0]);
    if (parsed) return parsed;
  }

  return '';
}

function extractVendorName(lines) {
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const match = line.match(
      /(?:Vendor(?:\s*Name)?|Supplier(?:\s*Name)?)\s*[:\-]\s*(.+)$/i
    );
    if (match) {
      let candidate = match[1].trim();
      // Strip trailing right-side column fields if merged on same row (e.g. Delivery :, Payment :, PO Date :)
      candidate = candidate
        .split(/\s+(?:Delivery|Payment|PO\s*Date|Order\s*Date|Date|PO\s*Number|Order\s*No)\s*[:\-]/i)[0]
        .trim();
      if (candidate) return candidate;
      if (i + 1 < lines.length) {
        return lines[i + 1].trim();
      }
    }
  }
  return '';
}

function extractPoTotal(lines) {
  const amountPattern =
    '(?:₹|INR|Rs\\.?)?\\s*([\\d,]+(?:\\.\\d{1,2})?)';

  // Search bottom-up so summary total takes precedence over column headers
  const priorityPatterns = [
    new RegExp(`(?:PO\\s*TOTAL|Grand\\s*Total|Total\\s*Amount|Net\\s*Total)\\s*[:\\-]?\\s*(?:₹|INR|Rs\\.?)?\\s*([\\d,]+(?:\\.\\d{1,2})?)`, 'i'),
    new RegExp(`\\bTotal\\b\\s*[:\\-]?\\s*${amountPattern}`, 'i')
  ];

  for (const regex of priorityPatterns) {
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      const match = lines[i].match(regex);
      if (match && match[1]) {
        const paise = parseCurrencyToPaise(match[1]);
        if (paise !== null && paise > 0) {
          return paise;
        }
      }
    }
  }
  return null;
}

function parseLineItemRow(line) {
  // Match row ending with: <qty> <unit_price> <line_total>
  // Supports optional leading Sr. number (e.g. "1  MC-001  Body Wash  500  Rs. 120.00  Rs. 60,000.00")
  const moneyToken = '(?:(?:₹|INR|Rs\\.?)\\s*)?[\\d,]+(?:\\.\\d{1,2})?';
  const rowRegex = new RegExp(
    `^(?:\\d+\\s+)?([A-Za-z0-9][A-Za-z0-9/_-]{1,24})\\s+(.+?)\\s+(\\d+)\\s+(${moneyToken})\\s+(${moneyToken})\\s*$`,
    'i'
  );

  const match = line.match(rowRegex);
  if (!match) return null;

  const sku = match[1].trim();
  const description = match[2].trim();
  const quantity = Number(match[3]);
  const unitPrice = parseCurrencyToPaise(match[4]);
  const lineTotal = parseCurrencyToPaise(match[5]);

  if (!sku || !description || !Number.isInteger(quantity) || quantity <= 0) return null;
  if (unitPrice === null || unitPrice <= 0 || lineTotal === null || lineTotal <= 0) return null;

  return {
    sku,
    description,
    quantity,
    unit_price: unitPrice,
    line_total: lineTotal
  };
}

function extractLineItems(lines) {
  let startIdx = -1;
  let endIdx = lines.length;

  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i].toLowerCase();
    if (
      startIdx === -1 &&
      (l.includes('sku') || l.includes('description') || l.includes('item')) &&
      (l.includes('qty') || l.includes('quantity') || l.includes('amount') || l.includes('price'))
    ) {
      startIdx = i + 1;
      continue;
    }
    if (
      startIdx !== -1 &&
      /(?:po\s*total|grand\s*total|sub\s*total|total\s*amount|authorised\s*signatory|authorized\s*signatory)/i.test(
        lines[i]
      )
    ) {
      endIdx = i;
      break;
    }
  }

  const candidateLines = startIdx !== -1 ? lines.slice(startIdx, endIdx) : lines;
  const items = [];

  for (const rawLine of candidateLines) {
    const line = rawLine.trim();
    if (!line || /^[-_=*]{3,}$/.test(line)) continue;
    if (/^(?:po\s*total|grand\s*total|sub\s*total)/i.test(line)) break;

    const parsed = parseLineItemRow(line);
    if (parsed) {
      items.push({
        ...parsed,
        sort_order: items.length
      });
    } else if (items.length > 0) {
      // Handle wrapped multi-line descriptions: append non-numeric/non-footer continuation text
      const isFooterNoise = /(?:signatory|terms|page\s+\d+|note:|gstin|pan:|thank\s+you)/i.test(line);
      if (!isFooterNoise && !/^\d+$/.test(line)) {
        items[items.length - 1].description = `${items[items.length - 1].description} ${line}`.trim();
      }
    }
  }

  return items;
}

/**
 * Parses a digital PDF buffer, detects garbled/unreadable text,
 * extracts L1 header fields and L2 line items, and runs server-side validation.
 */
export async function extractPOFromPdfBuffer(buffer) {
  let parsed;
  try {
    // Copy into an isolated Uint8Array so pdf.js never reads from a shared Node Buffer pool slab (byteOffset > 0)
    const pdfBytes = new Uint8Array(buffer);
    parsed = await pdfParse(pdfBytes, { pagerender: renderPageWithLayout });
  } catch (err) {
    return {
      readable: false,
      extraction_method: 'manual',
      message: UNREADABLE_PDF_MESSAGE,
      extracted: {
        po_number: '',
        po_date: '',
        vendor_name: '',
        po_total: null,
        line_items: []
      },
      validation: null
    };
  }

  const rawText = parsed?.text || '';
  const readability = assessTextReadability(rawText);

  if (!readability.readable) {
    return {
      readable: false,
      extraction_method: 'manual',
      message: UNREADABLE_PDF_MESSAGE,
      readability_reason: readability.reason,
      extracted: {
        po_number: '',
        po_date: '',
        vendor_name: '',
        po_total: null,
        line_items: []
      },
      validation: null
    };
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const poNumber = extractPoNumber(lines);
  const poDate = extractPoDate(lines);
  const vendorName = extractVendorName(lines);
  const poTotal = extractPoTotal(lines);
  const lineItems = extractLineItems(lines);

  const extracted = {
    po_number: poNumber,
    po_date: poDate,
    vendor_name: vendorName,
    po_total: poTotal,
    line_items: lineItems,
    extraction_method: 'text_layer'
  };

  const validation = validatePOBusinessRules({
    ...extracted,
    raw_po_date: poDate
  });

  return {
    readable: true,
    extraction_method: 'text_layer',
    message: validation.valid
      ? 'Digital PDF extracted and validated successfully.'
      : 'Digital PDF extracted. Please review the highlighted warnings or errors before submitting.',
    extracted,
    validation
  };
}
