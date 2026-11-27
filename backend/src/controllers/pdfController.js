import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { extractPOFromPdfBuffer } from '../services/pdfExtractor.js';
import { checkDuplicatePoNumber } from '../services/poService.js';
import {
  createSignedPdfUrl,
  isStorageConfigured,
  uploadPdfBuffer,
  validatePdfFile
} from '../services/storageService.js';
import { logger } from '../utils/logger.js';

export async function extractPdfHandler(req, res, next) {
  try {
    const file = req.file;
    validatePdfFile(file);

    const result = await extractPOFromPdfBuffer(file.buffer);

    let duplicateDetected = false;
    let duplicateMessage = null;
    if (result.readable && result.extracted?.po_number) {
      duplicateDetected = await checkDuplicatePoNumber(result.extracted.po_number);
      if (duplicateDetected) {
        duplicateMessage = `PO number ${result.extracted.po_number} already exists in the system.`;
      }
    }

    let pdfUrl = null;
    let signedPreviewUrl = null;
    let storageWarning = null;

    if (isStorageConfigured()) {
      const uploaded = await uploadPdfBuffer({
        buffer: file.buffer,
        originalName: file.originalname,
        userId: req.user.id
      });
      pdfUrl = uploaded.storagePath;
      const signed = await createSignedPdfUrl(pdfUrl);
      signedPreviewUrl = signed.url;
    } else if (env.NODE_ENV === 'production') {
      throw new AppError(
        503,
        'Object storage is not configured in production.',
        'STORAGE_NOT_CONFIGURED'
      );
    } else {
      storageWarning =
        'Supabase Storage is not configured in this environment; PDF was parsed without persisting to object storage.';
      logger.warn('PDF extracted without object storage configured', {
        userId: req.user.id,
        filename: file.originalname
      });
    }

    logger.info('PDF extraction completed', {
      userId: req.user.id,
      readable: result.readable,
      extractionMethod: result.extraction_method,
      duplicateDetected
    });

    res.status(200).json({
      ...result,
      pdf_url: pdfUrl,
      preview_url: signedPreviewUrl,
      storage_warning: storageWarning,
      duplicate_detected: duplicateDetected,
      duplicate_message: duplicateMessage
    });
  } catch (err) {
    next(err);
  }
}
