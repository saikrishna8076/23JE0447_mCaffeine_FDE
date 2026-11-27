import multer from 'multer';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: 'Route not found',
    code: 'NOT_FOUND'
  });
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error(err.message, { code: err.code, path: req.originalUrl, method: req.method });
    } else {
      logger.warn(err.message, { code: err.code, status: err.statusCode, path: req.originalUrl });
    }
    return res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
      ...(err.details ? { details: err.details } : {})
    });
  }

  if (err instanceof ZodError) {
    const issues = err.issues.map((i) => ({
      field: i.path.join('.'),
      message: i.message
    }));
    logger.warn('Request validation failed', { path: req.originalUrl, issues });
    return res.status(400).json({
      error: issues[0]?.message || 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: issues
    });
  }

  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Uploaded PDF exceeds the 5 MB file size limit.'
        : `File upload error: ${err.message}`;
    logger.warn(message, { code: err.code, path: req.originalUrl });
    return res.status(400).json({
      error: message,
      code: 'UPLOAD_ERROR'
    });
  }

  // PostgreSQL unique violation (duplicate PO number, etc.)
  if (err && err.code === '23505') {
    const isPoNumber =
      String(err.constraint || '').includes('po_number') ||
      String(err.detail || '').includes('po_number');
    const message = isPoNumber
      ? 'A Purchase Order with this PO number already exists.'
      : 'A record with this unique value already exists.';
    logger.warn('Database unique constraint violation', {
      constraint: err.constraint,
      path: req.originalUrl
    });
    return res.status(409).json({
      error: message,
      code: 'DUPLICATE_RECORD'
    });
  }

  // PostgreSQL check/foreign key violations
  if (err && (err.code === '23514' || err.code === '23503' || err.code === '22P02')) {
    logger.warn('Database constraint error', { pgCode: err.code, path: req.originalUrl });
    return res.status(400).json({
      error: 'Invalid data provided for Purchase Order.',
      code: 'INVALID_DATA'
    });
  }

  logger.error('Unhandled server error', {
    message: err?.message || 'Unknown error',
    stack: err?.stack,
    path: req.originalUrl,
    method: req.method
  });

  // Never expose stack traces or internal details to users
  return res.status(500).json({
    error: 'An unexpected server error occurred. Please try again later.',
    code: 'INTERNAL_SERVER_ERROR'
  });
}
