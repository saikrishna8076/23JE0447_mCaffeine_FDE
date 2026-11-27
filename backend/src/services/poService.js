import { query, withTransaction } from '../db/pool.js';
import {
  assertCanDecidePO,
  assertCanEditPO,
  assertCanSubmitPO,
  assertCanViewPO,
  hasRole
} from '../middleware/rbac.js';
import { AppError } from '../utils/errors.js';
import { normalizePOPayload, validatePOBusinessRules } from '../validators/poValidator.js';

function serializePO(poRow, lineItems = [], extra = {}) {
  return {
    id: poRow.id,
    po_number: poRow.po_number,
    po_date: poRow.po_date,
    vendor_name: poRow.vendor_name,
    po_total: Number(poRow.po_total),
    status: poRow.status,
    created_by: poRow.created_by,
    creator_username: poRow.creator_username || null,
    creator_email: poRow.creator_email || null,
    pdf_url: poRow.pdf_url || null,
    extraction_method: poRow.extraction_method || 'manual',
    created_at: poRow.created_at,
    updated_at: poRow.updated_at,
    line_items: lineItems.map((item) => ({
      id: item.id,
      po_id: item.po_id,
      sku: item.sku,
      description: item.description,
      quantity: Number(item.quantity),
      unit_price: Number(item.unit_price),
      line_total: Number(item.line_total),
      sort_order: Number(item.sort_order)
    })),
    ...extra
  };
}

async function fetchPORowWithCreator(dbClient, poId) {
  const { rows } = await dbClient.query(
    `SELECT po.*, u.username AS creator_username, u.email AS creator_email
     FROM purchase_orders po
     JOIN users u ON u.id = po.created_by
     WHERE po.id = $1`,
    [poId]
  );
  if (rows.length === 0) {
    throw new AppError(404, 'Purchase Order not found.', 'PO_NOT_FOUND');
  }
  return rows[0];
}

async function fetchLineItems(dbClient, poId) {
  const { rows } = await dbClient.query(
    `SELECT id, po_id, sku, description, quantity, unit_price, line_total, sort_order
     FROM line_items
     WHERE po_id = $1
     ORDER BY sort_order ASC, id ASC`,
    [poId]
  );
  return rows;
}

export async function checkDuplicatePoNumber(poNumber, excludePoId = null) {
  if (!poNumber || !poNumber.trim()) return false;
  const params = [poNumber.trim()];
  let sql = 'SELECT id FROM purchase_orders WHERE LOWER(po_number) = LOWER($1)';
  if (excludePoId) {
    params.push(excludePoId);
    sql += ' AND id <> $2';
  }
  sql += ' LIMIT 1';
  const { rows } = await query(sql, params);
  return rows.length > 0;
}

export async function listPOsForUser(user, { scope, status } = {}) {
  const isCreator = hasRole(user, 'creator');
  const isApprover = hasRole(user, 'approver');

  const conditions = [];
  const params = [];

  if (scope === 'mine') {
    if (!isCreator) {
      throw new AppError(403, 'Only Creators have personal Purchase Orders.', 'FORBIDDEN');
    }
    params.push(user.id);
    conditions.push(`po.created_by = $${params.length}`);
  } else if (scope === 'approvals') {
    if (!isApprover) {
      throw new AppError(403, 'Only Approvers can access the approval queue.', 'FORBIDDEN');
    }
    params.push(user.id);
    conditions.push(`po.created_by <> $${params.length}`);
    conditions.push(`po.status <> 'DRAFT'`);
  } else {
    // Default visibility based on backend-verified roles
    if (isCreator && isApprover) {
      params.push(user.id);
      conditions.push(`(po.created_by = $${params.length} OR po.status <> 'DRAFT')`);
    } else if (isApprover) {
      conditions.push(`po.status <> 'DRAFT'`);
    } else if (isCreator) {
      params.push(user.id);
      conditions.push(`po.created_by = $${params.length}`);
    } else {
      throw new AppError(403, 'No valid role assigned to view Purchase Orders.', 'FORBIDDEN');
    }
  }

  if (status && ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED'].includes(status.toUpperCase())) {
    params.push(status.toUpperCase());
    conditions.push(`po.status = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const { rows } = await query(
    `SELECT po.*, u.username AS creator_username, u.email AS creator_email,
            (SELECT COUNT(*)::int FROM line_items li WHERE li.po_id = po.id) AS line_item_count
     FROM purchase_orders po
     JOIN users u ON u.id = po.created_by
     ${whereClause}
     ORDER BY po.updated_at DESC, po.created_at DESC`,
    params
  );

  return rows.map((row) => ({
    ...serializePO(row, []),
    line_item_count: row.line_item_count
  }));
}

export async function getPODetailsForUser(user, poId) {
  const poRow = await fetchPORowWithCreator({ query }, poId);
  assertCanViewPO(user, poRow);

  const lineItems = await fetchLineItems({ query }, poId);
  const validation = validatePOBusinessRules({
    po_number: poRow.po_number,
    po_date: poRow.po_date,
    raw_po_date: poRow.po_date,
    vendor_name: poRow.vendor_name,
    po_total: Number(poRow.po_total),
    line_items: lineItems
  });

  const history = await getPOHistoryForUser(user, poId);
  return serializePO(poRow, lineItems, { validation, history });
}

export async function createPO(user, rawBody) {
  if (!hasRole(user, 'creator')) {
    throw new AppError(403, 'Only Creators can create Purchase Orders.', 'FORBIDDEN');
  }

  const normalized = normalizePOPayload(rawBody);
  const submitImmediately = Boolean(rawBody.submit);

  // Basic structural validation always required before DB insert
  const validation = validatePOBusinessRules(normalized, {
    requirePositiveTotal: submitImmediately
  });

  if (submitImmediately && !validation.valid) {
    throw new AppError(
      400,
      validation.errors[0]?.message || 'Purchase Order validation failed.',
      'PO_VALIDATION_FAILED',
      validation
    );
  }

  // Even for DRAFT, require valid header fields & valid line item inputs so DB constraints are respected
  const structuralErrors = [];
  if (!normalized.po_number) structuralErrors.push('PO number is required.');
  if (!normalized.po_date) structuralErrors.push('Valid PO date is required.');
  if (!normalized.vendor_name) structuralErrors.push('Vendor name is required.');
  if (normalized.po_total === null || normalized.po_total < 0) {
    structuralErrors.push('PO total must be a valid non-negative amount.');
  }
  for (let i = 0; i < normalized.line_items.length; i += 1) {
    const li = normalized.line_items[i];
    if (!li.sku || !li.description || !Number.isInteger(li.quantity) || li.quantity <= 0 || !Number.isInteger(li.unit_price) || li.unit_price <= 0 || !Number.isInteger(li.line_total) || li.line_total <= 0) {
      structuralErrors.push(`Line item ${i + 1} has invalid or missing values.`);
      break;
    }
  }

  if (structuralErrors.length > 0) {
    throw new AppError(400, structuralErrors[0], 'VALIDATION_ERROR', validation);
  }

  // Check duplicate PO number explicitly before insert (DB UNIQUE index also enforces atomically)
  const isDup = await checkDuplicatePoNumber(normalized.po_number);
  if (isDup) {
    throw new AppError(
      409,
      `PO number ${normalized.po_number} already exists and cannot be duplicated.`,
      'DUPLICATE_PO_NUMBER'
    );
  }

  const initialStatus = submitImmediately ? 'SUBMITTED' : 'DRAFT';

  const result = await withTransaction(async (client) => {
    const insertPO = await client.query(
      `INSERT INTO purchase_orders
         (po_number, po_date, vendor_name, po_total, status, created_by, pdf_url, extraction_method)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        normalized.po_number,
        normalized.po_date,
        normalized.vendor_name,
        normalized.po_total,
        initialStatus,
        user.id,
        normalized.pdf_url,
        normalized.extraction_method
      ]
    );
    const createdPo = insertPO.rows[0];

    const insertedItems = [];
    for (let i = 0; i < normalized.line_items.length; i += 1) {
      const item = normalized.line_items[i];
      const resItem = await client.query(
        `INSERT INTO line_items (po_id, sku, description, quantity, unit_price, line_total, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [
          createdPo.id,
          item.sku,
          item.description,
          item.quantity,
          item.unit_price,
          item.line_total,
          i
        ]
      );
      insertedItems.push(resItem.rows[0]);
    }

    await client.query(
      `INSERT INTO action_history (po_id, actor_id, action, remark)
       VALUES ($1, $2, 'CREATE', $3)`,
      [createdPo.id, user.id, `Created Purchase Order (${normalized.extraction_method})`]
    );

    if (submitImmediately) {
      await client.query(
        `INSERT INTO action_history (po_id, actor_id, action, remark)
         VALUES ($1, $2, 'SUBMIT', 'Submitted for approval')`,
        [createdPo.id, user.id]
      );
    }

    return { po: createdPo, lineItems: insertedItems };
  });

  const fullRow = await fetchPORowWithCreator({ query }, result.po.id);
  return serializePO(fullRow, result.lineItems, { validation });
}

export async function updatePO(user, poId, rawBody) {
  const existing = await fetchPORowWithCreator({ query }, poId);
  assertCanEditPO(user, existing);

  const normalized = normalizePOPayload({
    ...existing,
    ...rawBody,
    pdf_url: rawBody.pdf_url !== undefined ? rawBody.pdf_url : existing.pdf_url,
    extraction_method:
      rawBody.extraction_method !== undefined ? rawBody.extraction_method : existing.extraction_method
  });

  const validation = validatePOBusinessRules(normalized, { requirePositiveTotal: false });

  const structuralErrors = [];
  if (!normalized.po_number) structuralErrors.push('PO number is required.');
  if (!normalized.po_date) structuralErrors.push('Valid PO date is required.');
  if (!normalized.vendor_name) structuralErrors.push('Vendor name is required.');
  if (normalized.po_total === null || normalized.po_total < 0) {
    structuralErrors.push('PO total must be a valid non-negative amount.');
  }
  for (let i = 0; i < normalized.line_items.length; i += 1) {
    const li = normalized.line_items[i];
    if (!li.sku || !li.description || !Number.isInteger(li.quantity) || li.quantity <= 0 || !Number.isInteger(li.unit_price) || li.unit_price <= 0 || !Number.isInteger(li.line_total) || li.line_total <= 0) {
      structuralErrors.push(`Line item ${i + 1} has invalid or missing values.`);
      break;
    }
  }
  if (structuralErrors.length > 0) {
    throw new AppError(400, structuralErrors[0], 'VALIDATION_ERROR', validation);
  }

  const isDup = await checkDuplicatePoNumber(normalized.po_number, poId);
  if (isDup) {
    throw new AppError(
      409,
      `PO number ${normalized.po_number} already exists and cannot be duplicated.`,
      'DUPLICATE_PO_NUMBER'
    );
  }

  const result = await withTransaction(async (client) => {
    const updated = await client.query(
      `UPDATE purchase_orders
       SET po_number = $1,
           po_date = $2,
           vendor_name = $3,
           po_total = $4,
           pdf_url = $5,
           extraction_method = $6,
           updated_at = now()
       WHERE id = $7 AND status IN ('DRAFT', 'REJECTED')
       RETURNING *`,
      [
        normalized.po_number,
        normalized.po_date,
        normalized.vendor_name,
        normalized.po_total,
        normalized.pdf_url,
        normalized.extraction_method,
        poId
      ]
    );

    if (updated.rows.length === 0) {
      throw new AppError(409, 'Purchase Order status changed and can no longer be edited.', 'INVALID_STATUS_TRANSITION');
    }

    await client.query(`DELETE FROM line_items WHERE po_id = $1`, [poId]);

    const insertedItems = [];
    for (let i = 0; i < normalized.line_items.length; i += 1) {
      const item = normalized.line_items[i];
      const resItem = await client.query(
        `INSERT INTO line_items (po_id, sku, description, quantity, unit_price, line_total, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [poId, item.sku, item.description, item.quantity, item.unit_price, item.line_total, i]
      );
      insertedItems.push(resItem.rows[0]);
    }

    await client.query(
      `INSERT INTO action_history (po_id, actor_id, action, remark)
       VALUES ($1, $2, 'UPDATE', 'Updated Purchase Order details')`,
      [poId, user.id]
    );

    return { po: updated.rows[0], lineItems: insertedItems };
  });

  const fullRow = await fetchPORowWithCreator({ query }, poId);
  return serializePO(fullRow, result.lineItems, { validation });
}

export async function submitPO(user, poId) {
  return withTransaction(async (client) => {
    const poRow = await fetchPORowWithCreator(client, poId);
    assertCanSubmitPO(user, poRow);

    const lineItems = await fetchLineItems(client, poId);
    const validation = validatePOBusinessRules(
      {
        po_number: poRow.po_number,
        po_date: poRow.po_date,
        raw_po_date: poRow.po_date,
        vendor_name: poRow.vendor_name,
        po_total: Number(poRow.po_total),
        line_items: lineItems
      },
      { requirePositiveTotal: true }
    );

    if (!validation.valid) {
      throw new AppError(
        400,
        validation.errors[0]?.message || 'Purchase Order failed server-side validation.',
        'PO_VALIDATION_FAILED',
        validation
      );
    }

    const actionName = poRow.status === 'REJECTED' ? 'RESUBMIT' : 'SUBMIT';
    const remark =
      poRow.status === 'REJECTED'
        ? 'Edited and resubmitted after rejection'
        : 'Submitted for approval';

    const updated = await client.query(
      `UPDATE purchase_orders
       SET status = 'SUBMITTED',
           updated_at = now()
       WHERE id = $1 AND status IN ('DRAFT', 'REJECTED')
       RETURNING *`,
      [poId]
    );

    if (updated.rows.length === 0) {
      throw new AppError(409, 'Purchase Order cannot be submitted in its current state.', 'INVALID_STATUS_TRANSITION');
    }

    await client.query(
      `INSERT INTO action_history (po_id, actor_id, action, remark)
       VALUES ($1, $2, $3, $4)`,
      [poId, user.id, actionName, remark]
    );

    return serializePO({ ...poRow, ...updated.rows[0] }, lineItems, { validation });
  });
}

export async function approvePO(user, poId, remark = '') {
  return withTransaction(async (client) => {
    const poRow = await fetchPORowWithCreator(client, poId);
    assertCanDecidePO(user, poRow);

    // Atomic conditional update prevents concurrent double approvals
    const updated = await client.query(
      `UPDATE purchase_orders
       SET status = 'APPROVED',
           updated_at = now()
       WHERE id = $1 AND status = 'SUBMITTED'
       RETURNING *`,
      [poId]
    );

    if (updated.rows.length === 0) {
      throw new AppError(
        409,
        'Purchase Order is no longer in SUBMITTED status.',
        'INVALID_STATUS_TRANSITION'
      );
    }

    await client.query(
      `INSERT INTO action_history (po_id, actor_id, action, remark)
       VALUES ($1, $2, 'APPROVE', $3)`,
      [poId, user.id, remark?.trim() || 'Approved']
    );

    const lineItems = await fetchLineItems(client, poId);
    return serializePO({ ...poRow, ...updated.rows[0] }, lineItems);
  });
}

export async function rejectPO(user, poId, reason) {
  if (!reason || !reason.trim()) {
    throw new AppError(400, 'A rejection reason is required.', 'REJECTION_REASON_REQUIRED');
  }

  return withTransaction(async (client) => {
    const poRow = await fetchPORowWithCreator(client, poId);
    assertCanDecidePO(user, poRow);

    const updated = await client.query(
      `UPDATE purchase_orders
       SET status = 'REJECTED',
           updated_at = now()
       WHERE id = $1 AND status = 'SUBMITTED'
       RETURNING *`,
      [poId]
    );

    if (updated.rows.length === 0) {
      throw new AppError(
        409,
        'Purchase Order is no longer in SUBMITTED status.',
        'INVALID_STATUS_TRANSITION'
      );
    }

    await client.query(
      `INSERT INTO action_history (po_id, actor_id, action, remark)
       VALUES ($1, $2, 'REJECT', $3)`,
      [poId, user.id, reason.trim()]
    );

    const lineItems = await fetchLineItems(client, poId);
    return serializePO({ ...poRow, ...updated.rows[0] }, lineItems);
  });
}

export async function getPOHistoryForUser(user, poId) {
  const poRow = await fetchPORowWithCreator({ query }, poId);
  assertCanViewPO(user, poRow);

  const { rows } = await query(
    `SELECT ah.id, ah.po_id, ah.actor_id, ah.action, ah.remark, ah.created_at,
            u.username AS actor_username, u.roles AS actor_roles
     FROM action_history ah
     JOIN users u ON u.id = ah.actor_id
     WHERE ah.po_id = $1
     ORDER BY ah.created_at ASC, ah.id ASC`,
    [poId]
  );

  return rows;
}
