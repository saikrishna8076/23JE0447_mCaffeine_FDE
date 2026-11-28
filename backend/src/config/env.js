import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load backend/.env first, then project root .env (without overriding existing process.env)
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const databaseUrl =
  nodeEnv === 'test'
    ? process.env.TEST_DATABASE_URL || ''
    : process.env.DATABASE_URL || '';
const jwtSecret = process.env.JWT_SECRET || (nodeEnv === 'production' ? '' : 'dev-insecure-jwt-secret-change-me');

if (nodeEnv === 'production' && !jwtSecret) {
  throw new Error('FATAL: JWT_SECRET environment variable must be set in production.');
}

const corsOriginRaw = process.env.CORS_ORIGIN || 'http://localhost:5173';
const corsOrigins = corsOriginRaw
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

export const env = {
  NODE_ENV: nodeEnv,
  PORT: Number(process.env.PORT || 4000),
  CORS_ORIGINS: corsOrigins,
  DATABASE_URL: databaseUrl,  
  DATABASE_SSL: process.env.DATABASE_SSL === 'true',
  JWT_SECRET: jwtSecret,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '8h',
  SUPABASE_URL: process.env.SUPABASE_URL || '',
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  SUPABASE_STORAGE_BUCKET: process.env.SUPABASE_STORAGE_BUCKET || 'po-pdfs',
  SIGNED_URL_EXPIRES_SECONDS: Number(process.env.SIGNED_URL_EXPIRES_SECONDS || 300)
};
