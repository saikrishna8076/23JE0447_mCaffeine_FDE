import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FileText,
  History,
  Pencil,
  Send,
  ShieldAlert,
  XCircle
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { ApiError, api } from '../services/api';
import type { PurchaseOrder } from '../types/po';
import { formatDateDDMMYYYY, formatPaiseINR, formatTimestamp } from '../utils/format';

export function PODetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, hasRole } = useAuth();

  const [po, setPo] = useState<PurchaseOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [pdfSignedUrl, setPdfSignedUrl] = useState<string | null>(null);
  const [pdfLoading, setPdfLoading] = useState(false);

  const [approveOpen, setApproveOpen] = useState(false);
  const [approveRemark, setApproveRemark] = useState('');
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [submitOpen, setSubmitOpen] = useState(false);
  const [submittingAction, setSubmittingAction] = useState(false);

  const loadPO = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.getPO(id);
      setPo(res.purchase_order);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load Purchase Order.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadPO();
  }, [loadPO]);

  const handleOpenPdf = async () => {
    if (!po) return;
    setPdfLoading(true);
    setActionError('');
    try {
      const res = await api.getPOPdfUrl(po.id);
      setPdfSignedUrl(res.url);
      window.open(res.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Unable to fetch signed PDF link.');
    } finally {
      setPdfLoading(false);
    }
  };

  const handleSubmitPO = async () => {
    if (!po) return;
    setSubmittingAction(true);
    setActionError('');
    setActionSuccess('');
    try {
      const res = await api.submitPO(po.id);
      setPo((prev) => (prev ? { ...prev, ...res.purchase_order } : res.purchase_order));
      setSubmitOpen(false);
      setActionSuccess('Purchase Order submitted for approval.');
      await loadPO();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to submit Purchase Order.');
      setSubmitOpen(false);
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleApprovePO = async () => {
    if (!po) return;
    setSubmittingAction(true);
    setActionError('');
    setActionSuccess('');
    try {
      await api.approvePO(po.id, approveRemark);
      setApproveOpen(false);
      setApproveRemark('');
      setActionSuccess('Purchase Order approved.');
      await loadPO();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to approve Purchase Order.');
      setApproveOpen(false);
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleRejectPO = async () => {
    if (!po) return;
    if (!rejectReason.trim()) {
      setActionError('A rejection reason is mandatory.');
      return;
    }
    setSubmittingAction(true);
    setActionError('');
    setActionSuccess('');
    try {
      await api.rejectPO(po.id, rejectReason.trim());
      setRejectOpen(false);
      setRejectReason('');
      setActionSuccess('Purchase Order rejected.');
      await loadPO();
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Failed to reject Purchase Order.');
      setRejectOpen(false);
    } finally {
      setSubmittingAction(false);
    }
  };

  if (loading) {
    return <div className="p-10 text-center text-sm text-slate-500">Loading Purchase Order...</div>;
  }

  if (error || !po) {
    return (
      <div className="space-y-4">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600">
          <ArrowLeft className="h-4 w-4" /> Back to Dashboard
        </Link>
        <div className="flex items-center gap-2 rounded-xl bg-rose-50 p-5 text-sm text-rose-700 ring-1 ring-rose-200">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{error || 'Purchase Order not found.'}</span>
        </div>
      </div>
    );
  }

  const isOwner = Boolean(user && po.created_by === user.id);
  const canEdit = isOwner && hasRole('creator') && (po.status === 'DRAFT' || po.status === 'REJECTED');
  const canSubmit = isOwner && hasRole('creator') && (po.status === 'DRAFT' || po.status === 'REJECTED');
  const isEligibleApprover = hasRole('approver') && !isOwner && po.status === 'SUBMITTED';
  const selfApprovalBlocked = hasRole('approver') && isOwner && po.status === 'SUBMITTED';

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <Link
            to={hasRole('approver') && !isOwner ? '/approvals' : '/'}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Link>
          <div className="mt-2 flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{po.po_number}</h1>
            <StatusBadge status={po.status} />
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Created by <span className="font-medium text-slate-800">{po.creator_username}</span> &bull;{' '}
            Extraction: <span className="font-medium">{po.extraction_method}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {po.pdf_url && (
            <button
              type="button"
              disabled={pdfLoading}
              onClick={handleOpenPdf}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <FileText className="h-4 w-4 text-brand-600" />
              <span>{pdfLoading ? 'Generating link...' : 'View Original PDF'}</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          )}

          {canEdit && (
            <Link
              to={`/pos/${po.id}/edit`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Pencil className="h-4 w-4" />
              Edit PO
            </Link>
          )}

          {canSubmit && (
            <button
              type="button"
              onClick={() => setSubmitOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              <Send className="h-4 w-4" />
              {po.status === 'REJECTED' ? 'Resubmit PO' : 'Submit PO'}
            </button>
          )}

          {isEligibleApprover && (
            <>
              <button
                type="button"
                onClick={() => setRejectOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100"
              >
                <XCircle className="h-4 w-4" />
                Reject
              </button>
              <button
                type="button"
                onClick={() => setApproveOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-4 w-4" />
                Approve
              </button>
            </>
          )}
        </div>
      </div>

      {selfApprovalBlocked && (
        <div className="flex items-center gap-2.5 rounded-lg bg-amber-50 p-3.5 text-sm text-amber-800 ring-1 ring-amber-200">
          <ShieldAlert className="h-5 w-5 shrink-0" />
          <span>
            Self-approval control: You created this Purchase Order, so you cannot approve or reject it. Another Approver must decide.
          </span>
        </div>
      )}

      {actionError && (
        <div className="flex items-center gap-2 rounded-lg bg-rose-50 p-3.5 text-sm text-rose-700 ring-1 ring-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {actionSuccess && (
        <div className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3.5 text-sm text-emerald-700 ring-1 ring-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {pdfSignedUrl && (
        <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-600">
            <span>Signed PDF Preview (expires shortly)</span>
            <a
              href={pdfSignedUrl}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-brand-600 hover:underline"
            >
              Open in new tab
            </a>
          </div>
          <iframe
            title="Purchase Order PDF"
            src={pdfSignedUrl}
            className="h-96 w-full rounded-lg border border-slate-200"
          />
        </div>
      )}

      {/* Summary Metadata */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="text-xs font-medium uppercase text-slate-500">Vendor</div>
          <div className="mt-1 text-base font-semibold text-slate-900">{po.vendor_name}</div>
        </div>
        <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="text-xs font-medium uppercase text-slate-500">PO Date</div>
          <div className="mt-1 text-base font-semibold text-slate-900">
            {formatDateDDMMYYYY(po.po_date)}
          </div>
        </div>
        <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="text-xs font-medium uppercase text-slate-500">Printed PO Total</div>
          <div className="mt-1 text-base font-bold text-slate-900">
            {formatPaiseINR(po.po_total)}
          </div>
        </div>
        <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="text-xs font-medium uppercase text-slate-500">Server Validation</div>
          <div className="mt-1 text-sm font-semibold">
            {po.validation?.valid ? (
              <span className="text-emerald-700">
                {po.validation.checks.po_maths.status === 'NOT_CHECKED'
                  ? 'Valid (Line items not checked)'
                  : 'All Checks Passed'}
              </span>
            ) : (
              <span className="text-rose-700">Validation Issues Found</span>
            )}
          </div>
        </div>
      </div>

      {po.validation && !po.validation.valid && (
        <div className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800 ring-1 ring-rose-200">
          <div className="font-semibold">Validation Errors (Submission Blocked Until Fixed):</div>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
            {po.validation.errors.map((err, i) => (
              <li key={i}>{err.message}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Line Items Read-Only Table */}
      <div className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">
            Line Items ({po.line_items.length})
          </h2>
        </div>
        {po.line_items.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">
            No line items recorded for this Purchase Order.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3 text-right">Unit Price</th>
                  <th className="px-4 py-3 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {po.line_items.map((item, idx) => (
                  <tr key={item.id || idx}>
                    <td className="px-4 py-3 text-slate-500">{idx + 1}</td>
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-900">
                      {item.sku}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{item.description}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-slate-700">
                      {item.quantity}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-slate-700">
                      {formatPaiseINR(item.unit_price)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-slate-900">
                      {formatPaiseINR(item.line_total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Append-Only Action History */}
      <div className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        <div className="flex items-center gap-2 border-b border-slate-200 px-6 py-4">
          <History className="h-4 w-4 text-slate-500" />
          <h2 className="text-base font-semibold text-slate-900">Audit &amp; Action History</h2>
        </div>
        <div className="divide-y divide-slate-200">
          {(po.history || []).map((entry) => (
            <div key={entry.id} className="flex flex-col justify-between gap-2 px-6 py-4 sm:flex-row sm:items-center">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-800">
                    {entry.action}
                  </span>
                  <span className="text-sm font-medium text-slate-900">
                    {entry.actor_username}
                  </span>
                  <span className="text-xs text-slate-500">
                    ({entry.actor_roles.join(', ')})
                  </span>
                </div>
                {entry.remark && (
                  <p className="mt-1 text-sm text-slate-600">{entry.remark}</p>
                )}
              </div>
              <div className="text-xs text-slate-500">{formatTimestamp(entry.created_at)}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        open={submitOpen}
        title="Submit Purchase Order"
        description={`Submit ${po.po_number} (${formatPaiseINR(po.po_total)}) for Finance approval? You will not be able to edit it while it is under review.`}
        confirmLabel="Submit PO"
        loading={submittingAction}
        onConfirm={handleSubmitPO}
        onCancel={() => setSubmitOpen(false)}
      />

      <ConfirmDialog
        open={approveOpen}
        title="Approve Purchase Order"
        description={`Confirm approval of ${po.po_number} for ${formatPaiseINR(po.po_total)}? Approval is final and recorded in the audit log.`}
        confirmLabel="Confirm Approval"
        confirmVariant="success"
        loading={submittingAction}
        onConfirm={handleApprovePO}
        onCancel={() => setApproveOpen(false)}
      >
        <label className="block text-xs font-medium text-slate-700">
          Optional Approval Remark
        </label>
        <input
          type="text"
          value={approveRemark}
          onChange={(e) => setApproveRemark(e.target.value)}
          placeholder="e.g. Verified rates and quantity"
          className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </ConfirmDialog>

      <ConfirmDialog
        open={rejectOpen}
        title="Reject Purchase Order"
        description={`Reject ${po.po_number}? The creator will be able to edit and resubmit it.`}
        confirmLabel="Confirm Rejection"
        confirmVariant="danger"
        loading={submittingAction}
        onConfirm={handleRejectPO}
        onCancel={() => setRejectOpen(false)}
      >
        <label className="block text-xs font-semibold text-slate-700">
          Rejection Reason (Required) *
        </label>
        <textarea
          rows={3}
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          placeholder="Explain what needs to be corrected..."
          className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </ConfirmDialog>
    </div>
  );
}
