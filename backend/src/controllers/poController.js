import { z } from 'zod';
import { assertCanViewPO } from '../middleware/rbac.js';
import { query } from '../db/pool.js';
import {
  approvePO,
  createPO,
  getPODetailsForUser,
  getPOHistoryForUser,
  listPOsForUser,
  rejectPO,
  submitPO,
  updatePO
} from '../services/poService.js';
import { createSignedPdfUrl } from '../services/storageService.js';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { rejectSchema } from '../validators/poValidator.js';

const uuidSchema = z.string().uuid('Invalid Purchase Order ID');

function validatePoId(rawId) {
  const parsed = uuidSchema.safeParse(rawId);
  if (!parsed.success) {
    throw new AppError(400, 'Invalid Purchase Order ID format.', 'INVALID_PO_ID');
  }
  return parsed.data;
}

export async function listPOs(req, res, next) {
  try {
    const pos = await listPOsForUser(req.user, {
      scope: req.query.scope,
      status: req.query.status
    });
    res.status(200).json({ purchase_orders: pos });
  } catch (err) {
    next(err);
  }
}

export async function getPO(req, res, next) {
  try {
    const poId = validatePoId(req.params.id);
    const po = await getPODetailsForUser(req.user, poId);
    res.status(200).json({ purchase_order: po });
  } catch (err) {
    next(err);
  }
}

export async function createPOHandler(req, res, next) {
  try {
    const po = await createPO(req.user, req.body);
    logger.info('Purchase Order created', { poId: po.id, poNumber: po.po_number, by: req.user.username });
    res.status(201).json({ purchase_order: po });
  } catch (err) {
    next(err);
  }
}

export async function updatePOHandler(req, res, next) {
  try {
    const poId = validatePoId(req.params.id);
    const po = await updatePO(req.user, poId, req.body);
    logger.info('Purchase Order updated', { poId, by: req.user.username });
    res.status(200).json({ purchase_order: po });
  } catch (err) {
    next(err);
  }
}

export async function submitPOHandler(req, res, next) {
  try {
    const poId = validatePoId(req.params.id);
    const po = await submitPO(req.user, poId);
    logger.info('Purchase Order submitted', { poId, by: req.user.username });
    res.status(200).json({ purchase_order: po });
  } catch (err) {
    next(err);
  }
}

export async function approvePOHandler(req, res, next) {
  try {
    const poId = validatePoId(req.params.id);
    const remark = typeof req.body?.remark === 'string' ? req.body.remark : '';
    const po = await approvePO(req.user, poId, remark);
    logger.info('Purchase Order approved', { poId, by: req.user.username });
    res.status(200).json({ purchase_order: po });
  } catch (err) {
    next(err);
  }
}

export async function rejectPOHandler(req, res, next) {
  try {
    const poId = validatePoId(req.params.id);
    const parsed = rejectSchema.parse(req.body || {});
    const po = await rejectPO(req.user, poId, parsed.reason);
    logger.info('Purchase Order rejected', { poId, by: req.user.username });
    res.status(200).json({ purchase_order: po });
  } catch (err) {
    next(err);
  }
}

export async function getPOHistoryHandler(req, res, next) {
  try {
    const poId = validatePoId(req.params.id);
    const history = await getPOHistoryForUser(req.user, poId);
    res.status(200).json({ history });
  } catch (err) {
    next(err);
  }
}

export async function getPOPdfUrlHandler(req, res, next) {
  try {
    const poId = validatePoId(req.params.id);
    const { rows } = await query(`SELECT id, created_by, status, pdf_url FROM purchase_orders WHERE id = $1`, [poId]);
    if (rows.length === 0) {
      throw new AppError(404, 'Purchase Order not found.', 'PO_NOT_FOUND');
    }
    const po = rows[0];
    assertCanViewPO(req.user, po);

    const signed = await createSignedPdfUrl(po.pdf_url);
    res.status(200).json(signed);
  } catch (err) {
    next(err);
  }
}
