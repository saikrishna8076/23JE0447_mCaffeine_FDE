/**
 * Pure integer/string currency & date formatting helpers.
 */

export function rupeeInputToPaise(raw: string): number | null {
  const cleaned = String(raw || '')
    .trim()
    .replace(/₹/g, '')
    .replace(/\b(?:INR|RS)\b\.?/gi, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '');

  if (!cleaned || !/^\d+(?:\.\d+)?$/.test(cleaned)) {
    return null;
  }

  const [whole, frac = ''] = cleaned.split('.');
  if (frac.length > 2 && !/^0+$/.test(frac.slice(2))) {
    return null;
  }

  const paddedFrac = (frac.slice(0, 2) + '00').slice(0, 2);
  const total = Number(whole) * 100 + Number(paddedFrac);
  return Number.isSafeInteger(total) ? total : null;
}

export function paiseToRupeeInput(paise: number | null | undefined): string {
  if (paise === null || paise === undefined || !Number.isSafeInteger(paise)) return '';
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${paise < 0 ? '-' : ''}${whole}.${frac}`;
}

export function formatPaiseINR(paise: number | null | undefined): string {
  if (paise === null || paise === undefined || !Number.isSafeInteger(paise)) return '—';
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}₹${whole.toLocaleString('en-IN')}.${frac}`;
}

export function formatDateDDMMYYYY(iso: string | null | undefined): string {
  if (!iso) return '—';
  const match = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return iso;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}
