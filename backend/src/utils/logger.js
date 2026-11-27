const REDACTED_KEYS = new Set([
  'password',
  'password_hash',
  'token',
  'authorization',
  'jwt',
  'secret',
  'supabase_service_role_key',
  'database_url'
]);

function sanitizeMeta(meta) {
  if (!meta || typeof meta !== 'object') return meta;
  if (Array.isArray(meta)) return meta.map(sanitizeMeta);
  const out = {};
  for (const [key, value] of Object.entries(meta)) {
    if (REDACTED_KEYS.has(key.toLowerCase())) {
      out[key] = '[REDACTED]';
    } else if (value && typeof value === 'object') {
      out[key] = sanitizeMeta(value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

function log(level, message, meta = undefined) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...(meta !== undefined ? { meta: sanitizeMeta(meta) } : {})
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (message, meta) => log('info', message, meta),
  warn: (message, meta) => log('warn', message, meta),
  error: (message, meta) => log('error', message, meta)
};
