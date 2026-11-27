const MONTHS = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12
};

function isValidCalendarDate(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function toISODate(year, month, day) {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Parses common Indian and ISO PO date formats and normalizes to YYYY-MM-DD.
 * Supports:
 * - YYYY-MM-DD
 * - DD-MM-YYYY, DD/MM/YYYY, DD.MM.YYYY
 * - DD Mon YYYY, DD-Mon-YYYY, DD Month YYYY
 */
export function parseDateToISO(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.trim();

  // ISO: YYYY-MM-DD
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return isValidCalendarDate(year, month, day) ? toISODate(year, month, day) : null;
  }

  // Numeric DMY: 15-11-2026, 15/11/2026, 15.11.2026
  const dmyMatch = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    return isValidCalendarDate(year, month, day) ? toISODate(year, month, day) : null;
  }

  // Named month: 15 Nov 2026, 15-Nov-2026, 15 November 2026
  const namedMatch = s.match(/^(\d{1,2})[\s-]+([A-Za-z]+)[\s,-]+(\d{4})$/);
  if (namedMatch) {
    const day = Number(namedMatch[1]);
    const month = MONTHS[namedMatch[2].toLowerCase()];
    const year = Number(namedMatch[3]);
    if (!month) return null;
    return isValidCalendarDate(year, month, day) ? toISODate(year, month, day) : null;
  }

  return null;
}
