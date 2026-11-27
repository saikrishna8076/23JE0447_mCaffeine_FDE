/**
 * Monetary utilities using pure integer arithmetic in paise (1 INR = 100 paise).
 * Never uses IEEE 754 floating-point math for financial calculations.
 */

/**
 * Parses a currency string or decimal rupee string into integer paise.
 * Supports: "₹1,24,500.00", "Rs. 124500", "INR 1,24,500", "124,500", "95.5", "95.05".
 * Returns null if invalid or negative.
 */
export function parseCurrencyToPaise(raw) {
  if (raw === null || raw === undefined) return null;

  let str = String(raw).trim();
  if (!str) return null;

  // Remove currency prefixes/symbols and grouping commas/spaces
  str = str
    .replace(/₹/g, '')
    .replace(/\b(?:INR|RS)\b\.?/gi, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .trim();

  // Optional leading +; disallow negative amounts
  if (str.startsWith('+')) {
    str = str.slice(1);
  }
  if (!/^\d+(?:\.\d+)?$/.test(str)) {
    return null;
  }

  const [wholePart, fracPart = ''] = str.split('.');
  if (fracPart.length > 2) {
    // Allow trailing zeros like 120.000 only if extra digits are zeros; otherwise reject precision > 2 decimals
    const extra = fracPart.slice(2);
    if (!/^0+$/.test(extra)) {
      return null;
    }
  }

  const paddedFrac = (fracPart.slice(0, 2) + '00').slice(0, 2);
  const rupees = Number(wholePart);
  const paise = Number(paddedFrac);

  if (!Number.isSafeInteger(rupees) || !Number.isSafeInteger(paise)) {
    return null;
  }

  const totalPaise = rupees * 100 + paise;
  return Number.isSafeInteger(totalPaise) ? totalPaise : null;
}

/**
 * Converts integer paise to decimal rupee string (e.g. 12450050 -> "124500.50").
 */
export function paiseToRupeeString(paise) {
  const value = Number(paise);
  if (!Number.isSafeInteger(value)) return '0.00';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${frac}`;
}

/**
 * Formats integer paise in Indian currency style (e.g. 12450000 -> "₹1,24,500.00").
 */
export function formatPaiseToINR(paise) {
  const value = Number(paise);
  if (!Number.isSafeInteger(value)) return '₹0.00';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  const formattedWhole = whole.toLocaleString('en-IN');
  return `${sign}₹${formattedWhole}.${frac}`;
}
