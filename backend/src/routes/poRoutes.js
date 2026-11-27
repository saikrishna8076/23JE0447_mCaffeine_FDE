import { Router } from 'express';
import {
  approvePOHandler,
  createPOHandler,
  getPO,
  getPOHistoryHandler,
  getPOPdfUrlHandler,
  listPOs,
  rejectPOHandler,
  submitPOHandler,
  updatePOHandler
} from '../controllers/poController.js';
import { authenticate } from '../middleware/auth.js';
import { requireRole } from '../middleware/rbac.js';

const router = Router();

router.use(authenticate);

router.get('/', listPOs);
router.post('/', requireRole('creator'), createPOHandler);
router.get('/:id', getPO);
router.put('/:id', requireRole('creator'), updatePOHandler);

router.post('/:id/submit', requireRole('creator'), submitPOHandler);
router.post('/:id/approve', requireRole('approver'), approvePOHandler);
router.post('/:id/reject', requireRole('approver'), rejectPOHandler);
router.get('/:id/history', getPOHistoryHandler);
router.get('/:id/pdf', getPOPdfUrlHandler);

export default router;
