import { AppError } from '../utils/errors.js';

export function hasRole(user, role) {
  return Boolean(user && Array.isArray(user.roles) && user.roles.includes(role.toLowerCase()));
}

export function requireRole(...allowedRoles) {
  const normalized = allowedRoles.map((r) => r.toLowerCase());
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'Authentication required.', 'UNAUTHORIZED'));
    }
    const allowed = normalized.some((role) => hasRole(req.user, role));
    if (!allowed) {
      return next(new AppError(403, 'You do not have permission to perform this action.', 'FORBIDDEN'));
    }
    return next();
  };
}

/**
 * Authorization policy for viewing a single PO (including its PDF and action history).
 * - Owner/creator can always view their own PO in any status.
 * - Approver can view any non-DRAFT PO (SUBMITTED, APPROVED, REJECTED), never another user's DRAFT.
 * - Creators cannot view another creator's PO (returns 403 Forbidden).
 */
export function assertCanViewPO(user, po) {
  if (!user) {
    throw new AppError(401, 'Authentication required.', 'UNAUTHORIZED');
  }
  if (po.created_by === user.id) {
    return;
  }
  if (hasRole(user, 'approver') && po.status !== 'DRAFT') {
    return;
  }
  throw new AppError(403, 'You are not authorized to access this Purchase Order.', 'FORBIDDEN');
}

/**
 * Authorization policy for editing a PO.
 * - Must have 'creator' role AND be the PO's creator.
 * - PO must be in DRAFT or REJECTED status (SUBMITTED/APPROVED are locked).
 */
export function assertCanEditPO(user, po) {
  if (!user) {
    throw new AppError(401, 'Authentication required.', 'UNAUTHORIZED');
  }
  if (!hasRole(user, 'creator')) {
    throw new AppError(403, 'Only Creators can edit Purchase Orders.', 'FORBIDDEN');
  }
  if (po.created_by !== user.id) {
    throw new AppError(403, 'You can only edit your own Purchase Orders.', 'FORBIDDEN');
  }
  if (po.status !== 'DRAFT' && po.status !== 'REJECTED') {
    throw new AppError(
      409,
      `Purchase Order cannot be edited in ${po.status} status.`,
      'INVALID_STATUS_TRANSITION'
    );
  }
}

/**
 * Authorization policy for submitting/resubmitting a PO.
 */
export function assertCanSubmitPO(user, po) {
  if (!user) {
    throw new AppError(401, 'Authentication required.', 'UNAUTHORIZED');
  }
  if (!hasRole(user, 'creator')) {
    throw new AppError(403, 'Only Creators can submit Purchase Orders.', 'FORBIDDEN');
  }
  if (po.created_by !== user.id) {
    throw new AppError(403, 'You can only submit your own Purchase Orders.', 'FORBIDDEN');
  }
  if (po.status !== 'DRAFT' && po.status !== 'REJECTED') {
    throw new AppError(
      409,
      `Purchase Order cannot be submitted from ${po.status} status.`,
      'INVALID_STATUS_TRANSITION'
    );
  }
}

/**
 * Authorization policy for approving/rejecting a PO.
 * - Must have 'approver' role.
 * - Self-approval/self-rejection is strictly forbidden (even for lead1).
 * - Only SUBMITTED POs can be approved or rejected.
 */
export function assertCanDecidePO(user, po) {
  if (!user) {
    throw new AppError(401, 'Authentication required.', 'UNAUTHORIZED');
  }
  if (!hasRole(user, 'approver')) {
    throw new AppError(403, 'Only Approvers can approve or reject Purchase Orders.', 'FORBIDDEN');
  }
  if (po.created_by === user.id) {
    throw new AppError(
      403,
      'You cannot approve or reject a Purchase Order that you created.',
      'SELF_APPROVAL_FORBIDDEN'
    );
  }
  if (po.status !== 'SUBMITTED') {
    throw new AppError(
      409,
      `Only SUBMITTED Purchase Orders can be approved or rejected (current status: ${po.status}).`,
      'INVALID_STATUS_TRANSITION'
    );
  }
}
