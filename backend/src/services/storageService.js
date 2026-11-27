import crypto from 'node:crypto';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5 MB

let supabaseAdminClient = null;

export function isStorageConfigured() {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY && env.SUPABASE_STORAGE_BUCKET);
}

function getSupabaseClient() {
  if (!isStorageConfigured()) {
    throw new AppError(
      503,
      'Object storage is not configured. Please set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and SUPABASE_STORAGE_BUCKET.',
      'STORAGE_NOT_CONFIGURED'
    );
  }
  if (!supabaseAdminClient) {
    supabaseAdminClient = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
  }
  return supabaseAdminClient;
}

export function validatePdfFile(file) {
  if (!file || !file.buffer) {
    throw new AppError(400, 'Please attach a PDF file.', 'MISSING_FILE');
  }

  if (file.size > MAX_PDF_BYTES || file.buffer.length > MAX_PDF_BYTES) {
    throw new AppError(400, 'Uploaded PDF exceeds the 5 MB limit.', 'FILE_TOO_LARGE');
  }

  const ext = path.extname(file.originalname || '').toLowerCase();
  if (ext !== '.pdf') {
    throw new AppError(400, 'Only .pdf files are accepted.', 'INVALID_FILE_EXTENSION');
  }

  const mime = (file.mimetype || '').toLowerCase();
  if (mime !== 'application/pdf' && mime !== 'application/x-pdf') {
    throw new AppError(400, 'Invalid MIME type. Expected application/pdf.', 'INVALID_MIME_TYPE');
  }

  // Verify PDF magic bytes (%PDF-)
  const header = file.buffer.subarray(0, 5).toString('ascii');
  if (header !== '%PDF-') {
    throw new AppError(400, 'Uploaded file is not a valid PDF document.', 'INVALID_PDF_HEADER');
  }
}

function sanitizeFilename(name) {
  const base = path.basename(name || 'document.pdf', '.pdf')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return `${base || 'po_document'}.pdf`;
}

export async function uploadPdfBuffer({ buffer, originalName, userId }) {
  const supabase = getSupabaseClient();
  const safeName = sanitizeFilename(originalName);
  const objectPath = `${userId}/${Date.now()}-${crypto.randomUUID()}-${safeName}`;

  const { error } = await supabase.storage
    .from(env.SUPABASE_STORAGE_BUCKET)
    .upload(objectPath, buffer, {
      contentType: 'application/pdf',
      upsert: false
    });

  if (error) {
    logger.error('Supabase Storage upload failed', { error: error.message, objectPath });
    throw new AppError(502, 'Failed to store PDF file in object storage.', 'STORAGE_UPLOAD_FAILED');
  }

  return { storagePath: objectPath };
}

export async function createSignedPdfUrl(storagePath) {
  if (!storagePath) {
    throw new AppError(404, 'No PDF document is attached to this Purchase Order.', 'PDF_NOT_FOUND');
  }

  const supabase = getSupabaseClient();
  const expiresIn = env.SIGNED_URL_EXPIRES_SECONDS;

  const { data, error } = await supabase.storage
    .from(env.SUPABASE_STORAGE_BUCKET)
    .createSignedUrl(storagePath, expiresIn);

  if (error || !data?.signedUrl) {
    logger.error('Failed to create signed URL', { error: error?.message, storagePath });
    throw new AppError(502, 'Unable to generate secure PDF access link.', 'SIGNED_URL_FAILED');
  }

  return {
    url: data.signedUrl,
    expiresIn
  };
}

export async function deletePdfObject(storagePath) {
  if (!storagePath || !isStorageConfigured()) return;
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.storage.from(env.SUPABASE_STORAGE_BUCKET).remove([storagePath]);
    if (error) {
      logger.warn('Failed to clean up uploaded PDF during rollback', {
        error: error.message,
        storagePath
      });
    }
  } catch (err) {
    logger.warn('Cleanup error while deleting PDF object', { error: err.message, storagePath });
  }
}
