import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Eye, XCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { ApiError, api } from '../services/api';
import type { PurchaseOrder } from '../types/po';
import { formatDateDDMMYYYY, formatPaiseINR, formatTimestamp } from '../utils/format';

export function ApproverDashboardPage() {
  const { user } = useAuth();
  const [pos, setPos] = useState<PurchaseOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'SUBMITTED' | 'DECIDED'>('SUBMITTED');

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .listPOs({ scope: 'approvals' })
      .then((res) => {
        if (active) setPos(res.purchase_orders);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'Failed to load approval queue.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const stats = useMemo(() => {
    const pending = pos.filter((p) => p.status === 'SUBMITTED');
    const approved = pos.filter((p) => p.status === 'APPROVED');
    const rejected = pos.filter((p) => p.status === 'REJECTED');
    const pendingValue = pending.reduce((sum, p) => sum + p.po_total, 0);
    return {
      pendingCount: pending.length,
      approvedCount: approved.length,
      rejectedCount: rejected.length,
      pendingValue
    };
  }, [pos]);

  const visibleRows = useMemo(() => {
    if (tab === 'SUBMITTED') {
      return pos.filter((p) => p.status === 'SUBMITTED');
    }
    return pos.filter((p) => p.status === 'APPROVED' || p.status === 'REJECTED');
  }, [pos, tab]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Approver Queue
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Review submitted Purchase Orders from creators. Self-created Purchase Orders are excluded and blocked by server-side policy.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-slate-500">
            <span>Pending Approvals</span>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-700">{stats.pendingCount}</div>
        </div>

        <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-slate-500">
            <span>Pending Value</span>
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {formatPaiseINR(stats.pendingValue)}
          </div>
        </div>

        <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-slate-500">
            <span>Approved POs</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-700">{stats.approvedCount}</div>
        </div>

        <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wide text-slate-500">
            <span>Rejected POs</span>
            <XCircle className="h-4 w-4 text-rose-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-700">{stats.rejectedCount}</div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg bg-rose-50 p-4 text-sm text-rose-700 ring-1 ring-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab('SUBMITTED')}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
                tab === 'SUBMITTED'
                  ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-200'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Awaiting Decision ({stats.pendingCount})
            </button>
            <button
              type="button"
              onClick={() => setTab('DECIDED')}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
                tab === 'DECIDED'
                  ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-200'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Decided ({stats.approvedCount + stats.rejectedCount})
            </button>
          </div>
          <span className="text-xs text-slate-500">Reviewer: {user?.username}</span>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading approval queue...</div>
        ) : visibleRows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            {tab === 'SUBMITTED'
              ? 'No Purchase Orders are currently waiting for approval.'
              : 'No approved or rejected Purchase Orders yet.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">PO Number</th>
                  <th className="px-4 py-3">Vendor</th>
                  <th className="px-4 py-3">Creator</th>
                  <th className="px-4 py-3">PO Date</th>
                  <th className="px-4 py-3">Updated</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {visibleRows.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900">
                      <Link to={`/pos/${po.id}`} className="hover:text-brand-600 hover:underline">
                        {po.po_number}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{po.vendor_name}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {po.creator_username || '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {formatDateDDMMYYYY(po.po_date)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                      {formatTimestamp(po.updated_at)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-medium text-slate-900">
                      {formatPaiseINR(po.po_total)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <StatusBadge status={po.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <Link
                        to={`/pos/${po.id}`}
                        className="inline-flex items-center gap-1 rounded-md bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {po.status === 'SUBMITTED' ? 'Review & Decide' : 'View Details'}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
