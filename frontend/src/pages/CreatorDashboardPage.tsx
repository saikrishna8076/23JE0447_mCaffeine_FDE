import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Eye, FilePlus2, Pencil, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { ApiError, api } from '../services/api';
import type { POStatus, PurchaseOrder } from '../types/po';
import { formatDateDDMMYYYY, formatPaiseINR } from '../utils/format';

export function CreatorDashboardPage() {
  const { user } = useAuth();
  const [pos, setPos] = useState<PurchaseOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .listPOs({ scope: 'mine' })
      .then((res) => {
        if (active) setPos(res.purchase_orders);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'Failed to load Purchase Orders.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const counts = useMemo(() => {
    const map: Record<'TOTAL' | POStatus, number> = {
      TOTAL: pos.length,
      DRAFT: 0,
      SUBMITTED: 0,
      APPROVED: 0,
      REJECTED: 0
    };
    for (const po of pos) {
      map[po.status] = (map[po.status] || 0) + 1;
    }
    return map;
  }, [pos]);

  const filteredPOs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pos.filter((po) => {
      if (statusFilter !== 'ALL' && po.status !== statusFilter) return false;
      if (!q) return true;
      return (
        po.po_number.toLowerCase().includes(q) ||
        po.vendor_name.toLowerCase().includes(q)
      );
    });
  }, [pos, statusFilter, searchQuery]);

  const statCards = [
    { label: 'Total POs', value: counts.TOTAL, filter: 'ALL', color: 'text-slate-900' },
    { label: 'Draft', value: counts.DRAFT, filter: 'DRAFT', color: 'text-slate-700' },
    { label: 'Submitted', value: counts.SUBMITTED, filter: 'SUBMITTED', color: 'text-amber-700' },
    { label: 'Approved', value: counts.APPROVED, filter: 'APPROVED', color: 'text-emerald-700' },
    { label: 'Rejected', value: counts.REJECTED, filter: 'REJECTED', color: 'text-rose-700' }
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            My Purchase Orders
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Signed in as <span className="font-medium text-slate-800">{user?.username}</span>. Showing only Purchase Orders created by you.
          </p>
        </div>

        <Link
          to="/pos/new"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700"
        >
          <FilePlus2 className="h-4 w-4" />
          New Purchase Order
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        {statCards.map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => setStatusFilter(card.filter)}
            className={`rounded-xl bg-white p-4 text-left shadow-sm ring-1 transition ${
              statusFilter === card.filter
                ? 'ring-2 ring-brand-500'
                : 'ring-slate-200 hover:ring-slate-300'
            }`}
          >
            <div className="text-xs font-medium uppercase tracking-wide text-slate-500">
              {card.label}
            </div>
            <div className={`mt-2 text-2xl font-bold ${card.color}`}>{card.value}</div>
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg bg-rose-50 p-4 text-sm text-rose-700 ring-1 ring-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search PO number or vendor..."
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
          </div>
          <div className="text-xs text-slate-500">
            Showing {filteredPOs.length} of {pos.length} Purchase Orders
          </div>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading Purchase Orders...</div>
        ) : filteredPOs.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-slate-700">No Purchase Orders found.</p>
            <p className="mt-1 text-xs text-slate-500">
              Upload a digital PO PDF or create one manually to get started.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">PO Number</th>
                  <th className="px-4 py-3">Vendor</th>
                  <th className="px-4 py-3">PO Date</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {filteredPOs.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900">
                      <Link to={`/pos/${po.id}`} className="hover:text-brand-600 hover:underline">
                        {po.po_number}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{po.vendor_name}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {formatDateDDMMYYYY(po.po_date)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-medium text-slate-900">
                      {formatPaiseINR(po.po_total)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                      {po.extraction_method === 'text_layer' ? 'PDF Text Layer' : 'Manual'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <StatusBadge status={po.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Link
                          to={`/pos/${po.id}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </Link>
                        {(po.status === 'DRAFT' || po.status === 'REJECTED') && (
                          <Link
                            to={`/pos/${po.id}/edit`}
                            className="inline-flex items-center gap-1 rounded-md border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700 hover:bg-brand-100"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Edit
                          </Link>
                        )}
                      </div>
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
