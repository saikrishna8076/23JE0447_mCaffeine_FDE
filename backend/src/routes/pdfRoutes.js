import { Router } from 'express';
import multer from 'multer';
import { extractPdfHandler } from '../controllers/pdfController.js';
import { authenticate } from '../middleware/auth.js';
import { requireRole } from '../middleware/rbac.js';
import { MAX_PDF_BYTES } from '../services/storageService.js';

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_BYTES,
    files: 1
  }
});

router.post('/extract', authenticate, requireRole('creator'), upload.single('file'), extractPdfHandler);

export default router;
