import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  Plus,
  Trash2,
  UploadCloud
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError, api, type PopayloadInput } from '../services/api';
import { formatPaiseINR, paiseToRupeeInput, rupeeInputToPaise } from '../utils/format';

interface EditableLineItem {
  sku: string;
  description: string;
  quantity: string;
  unitPriceRupees: string;
  lineTotalRupees: string;
}

function emptyLineItem(): EditableLineItem {
  return {
    sku: '',
    description: '',
    quantity: '1',
    unitPriceRupees: '',
    lineTotalRupees: ''
  };
}

export function POFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const [loadingPO, setLoadingPO] = useState(isEdit);
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);

  const [poNumber, setPoNumber] = useState('');
  const [poDate, setPoDate] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [poTotalRupees, setPoTotalRupees] = useState('');
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [extractionMethod, setExtractionMethod] = useState<'text_layer' | 'manual' | 'ocr'>('manual');
  const [lineItems, setLineItems] = useState<EditableLineItem[]>([]);

  const [bannerMessage, setBannerMessage] = useState<{
    type: 'info' | 'warning' | 'error' | 'success';
    text: string;
  } | null>(null);
  const [duplicateAlert, setDuplicateAlert] = useState<string | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoadingPO(true);
    api
      .getPO(id)
      .then((res) => {
        if (!active) return;
        const po = res.purchase_order;
        setPoNumber(po.po_number);
        setPoDate(po.po_date);
        setVendorName(po.vendor_name);
        setPoTotalRupees(paiseToRupeeInput(po.po_total));
        setPdfUrl(po.pdf_url);
        setExtractionMethod(po.extraction_method || 'manual');
        setLineItems(
          po.line_items.map((li) => ({
            sku: li.sku,
            description: li.description,
            quantity: String(li.quantity),
            unitPriceRupees: paiseToRupeeInput(li.unit_price),
            lineTotalRupees: paiseToRupeeInput(li.line_total)
          }))
        );
      })
      .catch((err) => {
        if (active) {
          setServerError(err instanceof ApiError ? err.message : 'Unable to load Purchase Order.');
        }
      })
      .finally(() => {
        if (active) setLoadingPO(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  // Live client-side preview of the same business rules enforced on the server
  const liveChecks = useMemo(() => {
    const missing: string[] = [];
    if (!poNumber.trim()) missing.push('PO number');
    if (!poDate.trim()) missing.push('PO date');
    if (!vendorName.trim()) missing.push('Vendor name');

    const poTotalPaise = rupeeInputToPaise(poTotalRupees);
    if (poTotalPaise === null || poTotalPaise <= 0) missing.push('PO total');

    const rowErrors: Record<number, string> = {};
    let sumLinePaise = 0;

    lineItems.forEach((row, idx) => {
      const qty = Number(row.quantity);
      const unitPaise = rupeeInputToPaise(row.unitPriceRupees);
      const linePaise = rupeeInputToPaise(row.lineTotalRupees);

      if (!row.sku.trim() || !row.description.trim()) {
        rowErrors[idx] = 'SKU and description are required.';
        return;
      }
      if (!Number.isInteger(qty) || qty <= 0) {
        rowErrors[idx] = 'Quantity must be a positive integer.';
        return;
      }
      if (unitPaise === null || unitPaise <= 0) {
        rowErrors[idx] = 'Unit price must be greater than zero.';
        return;
      }
      if (linePaise === null || linePaise <= 0) {
        rowErrors[idx] = 'Line total must be greater than zero.';
        return;
      }

      sumLinePaise += linePaise;
      const expected = qty * unitPaise;
      if (Math.abs(expected - linePaise) > 100) {
        rowErrors[idx] = `Qty × Unit Price = ${formatPaiseINR(expected)}, but Line Total is ${formatPaiseINR(linePaise)}.`;
      }
    });

    const hasLineItems = lineItems.length > 0;
    const poMathsMatch =
      hasLineItems && poTotalPaise !== null && Math.abs(sumLinePaise - poTotalPaise) <= 100;

    return {
      missing,
      poTotalPaise,
      rowErrors,
      sumLinePaise,
      hasLineItems,
      poMathsMatch,
      canSubmit:
        missing.length === 0 &&
        Object.keys(rowErrors).length === 0 &&
        (!hasLineItems || poMathsMatch) &&
        !duplicateAlert
    };
  }, [poNumber, poDate, vendorName, poTotalRupees, lineItems, duplicateAlert]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setServerError(null);
    setBannerMessage(null);
    setDuplicateAlert(null);
    setStorageWarning(null);
    setExtracting(true);

    try {
      const res = await api.extractPdf(file);
      setPdfUrl(res.pdf_url);
      setPreviewUrl(res.preview_url);
      setExtractionMethod(res.extraction_method);

      if (res.storage_warning) {
        setStorageWarning(res.storage_warning);
      }

      if (!res.readable) {
        // Garbled / scanned PDF: do not populate form with garbage
        setPoNumber('');
        setPoDate('');
        setVendorName('');
        setPoTotalRupees('');
        setLineItems([]);
        setBannerMessage({
          type: 'warning',
          text: res.message
        });
        return;
      }

      setPoNumber(res.extracted.po_number || '');
      setPoDate(res.extracted.po_date || '');
      setVendorName(res.extracted.vendor_name || '');
      setPoTotalRupees(
        res.extracted.po_total !== null ? paiseToRupeeInput(res.extracted.po_total) : ''
      );
      setLineItems(
        (res.extracted.line_items || []).map((li) => ({
          sku: li.sku,
          description: li.description,
          quantity: String(li.quantity),
          unitPriceRupees: paiseToRupeeInput(li.unit_price),
          lineTotalRupees: paiseToRupeeInput(li.line_total)
        }))
      );

      if (res.duplicate_detected && res.duplicate_message) {
        setDuplicateAlert(res.duplicate_message);
      }

      setBannerMessage({
        type: res.validation && !res.validation.valid ? 'warning' : 'success',
        text: res.message
      });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'PDF upload/extraction failed.');
    } finally {
      setExtracting(false);
      e.target.value = '';
    }
  };

  const updateLineItem = (index: number, patch: Partial<EditableLineItem>) => {
    setLineItems((prev) =>
      prev.map((item, i) => {
        if (i !== index) return item;
        return { ...item, ...patch };
      })
    );
  };

  const recalculateRowTotal = (index: number) => {
    setLineItems((prev) =>
      prev.map((item, i) => {
        if (i !== index) return item;
        const qty = Number(item.quantity);
        const unitPaise = rupeeInputToPaise(item.unitPriceRupees);
        if (Number.isInteger(qty) && qty > 0 && unitPaise !== null && unitPaise > 0) {
          return { ...item, lineTotalRupees: paiseToRupeeInput(qty * unitPaise) };
        }
        return item;
      })
    );
  };

  const buildPayload = (submitImmediately: boolean): PopayloadInput | null => {
    const poTotalPaise = rupeeInputToPaise(poTotalRupees);
    if (poTotalPaise === null) {
      setServerError('Please enter a valid PO total amount.');
      return null;
    }

    const parsedItems = [];
    for (let i = 0; i < lineItems.length; i += 1) {
      const li = lineItems[i];
      const qty = Number(li.quantity);
      const unitPaise = rupeeInputToPaise(li.unitPriceRupees);
      const linePaise = rupeeInputToPaise(li.lineTotalRupees);
      if (
        !li.sku.trim() ||
        !li.description.trim() ||
        !Number.isInteger(qty) ||
        qty <= 0 ||
        unitPaise === null ||
        unitPaise <= 0 ||
        linePaise === null ||
        linePaise <= 0
      ) {
        setServerError(`Line item row ${i + 1} has missing or invalid numeric values.`);
        return null;
      }
      parsedItems.push({
        sku: li.sku.trim(),
        description: li.description.trim(),
        quantity: qty,
        unit_price_paise: unitPaise,
        line_total_paise: linePaise,
        sort_order: i
      });
    }

    return {
      po_number: poNumber.trim(),
      po_date: poDate.trim(),
      vendor_name: vendorName.trim(),
      po_total_paise: poTotalPaise,
      pdf_url: pdfUrl,
      extraction_method: extractionMethod,
      submit: submitImmediately,
      line_items: parsedItems
    };
  };

  const handleSave = async (submitImmediately: boolean) => {
    setServerError(null);
    const payload = buildPayload(submitImmediately);
    if (!payload) return;

    setSaving(true);
    try {
      let savedId = id;
      if (isEdit && id) {
        await api.updatePO(id, { ...payload, submit: false });
        if (submitImmediately) {
          await api.submitPO(id);
        }
      } else {
        const res = await api.createPO(payload);
        savedId = res.purchase_order.id;
      }
      navigate(`/pos/${savedId}`);
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else {
        setServerError('Failed to save Purchase Order.');
      }
    } finally {
      setSaving(false);
    }
  };

  if (loadingPO) {
    return <div className="p-10 text-center text-sm text-slate-500">Loading Purchase Order...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Link>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
            {isEdit ? `Edit Purchase Order (${poNumber})` : 'Create Purchase Order'}
          </h1>
        </div>
        <div className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700">
          Extraction Method:{' '}
          <span className="font-semibold">
            {extractionMethod === 'text_layer' ? 'PDF Text Layer' : 'Manual Entry'}
          </span>
        </div>
      </div>

      {/* PDF Upload Card */}
      <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              1. Upload Digital Purchase Order PDF (Optional)
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Upload a digital PDF (max 5 MB) to auto-extract header fields and line items, or fill the form manually below.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-brand-300 bg-brand-50 px-4 py-2.5 text-sm font-semibold text-brand-700 hover:bg-brand-100">
            <UploadCloud className="h-4 w-4" />
            <span>{extracting ? 'Extracting PDF...' : 'Upload PO PDF'}</span>
            <input
              type="file"
              accept=".pdf,application/pdf"
              disabled={extracting}
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>

        {previewUrl && (
          <div className="mt-3 flex items-center gap-2 text-xs text-slate-600">
            <FileText className="h-4 w-4 text-brand-600" />
            <span>PDF stored securely in private object storage.</span>
            <a
              href={previewUrl}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-brand-600 hover:underline"
            >
              Open PDF preview
            </a>
          </div>
        )}

        {storageWarning && (
          <div className="mt-3 rounded-lg bg-slate-100 p-3 text-xs text-slate-700">
            {storageWarning}
          </div>
        )}

        {bannerMessage && (
          <div
            className={`mt-4 flex items-start gap-2.5 rounded-lg p-3.5 text-sm ring-1 ring-inset ${
              bannerMessage.type === 'warning'
                ? 'bg-amber-50 text-amber-800 ring-amber-200'
                : bannerMessage.type === 'error'
                ? 'bg-rose-50 text-rose-700 ring-rose-200'
                : 'bg-emerald-50 text-emerald-700 ring-emerald-200'
            }`}
          >
            {bannerMessage.type === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{bannerMessage.text}</span>
          </div>
        )}

        {duplicateAlert && (
          <div className="mt-3 flex items-start gap-2.5 rounded-lg bg-rose-50 p-3.5 text-sm font-medium text-rose-700 ring-1 ring-inset ring-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Duplicate Detected: {duplicateAlert}</span>
          </div>
        )}
      </div>

      {serverError && (
        <div className="flex items-start gap-2.5 rounded-lg bg-rose-50 p-4 text-sm text-rose-700 ring-1 ring-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{serverError}</span>
        </div>
      )}

      {/* Header Fields Review Form */}
      <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-base font-semibold text-slate-900">2. Purchase Order Details</h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              PO Number *
            </label>
            <input
              type="text"
              value={poNumber}
              onChange={(e) => {
                setPoNumber(e.target.value);
                setDuplicateAlert(null);
              }}
              placeholder="e.g. PO-2026-001"
              className={`mt-1.5 block w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${
                !poNumber.trim() || duplicateAlert
                  ? 'border-rose-300 bg-rose-50/40 focus:border-rose-500 focus:ring-rose-500/20'
                  : 'border-slate-300 focus:border-brand-500 focus:ring-brand-500/20'
              }`}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              PO Date (YYYY-MM-DD) *
            </label>
            <input
              type="date"
              value={poDate}
              onChange={(e) => setPoDate(e.target.value)}
              className={`mt-1.5 block w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${
                !poDate.trim()
                  ? 'border-rose-300 bg-rose-50/40 focus:border-rose-500 focus:ring-rose-500/20'
                  : 'border-slate-300 focus:border-brand-500 focus:ring-brand-500/20'
              }`}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Vendor Name *
            </label>
            <input
              type="text"
              value={vendorName}
              onChange={(e) => setVendorName(e.target.value)}
              placeholder="e.g. ABC Industries"
              className={`mt-1.5 block w-full rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2 ${
                !vendorName.trim()
                  ? 'border-rose-300 bg-rose-50/40 focus:border-rose-500 focus:ring-rose-500/20'
                  : 'border-slate-300 focus:border-brand-500 focus:ring-brand-500/20'
              }`}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Printed PO Total (INR) *
            </label>
            <input
              type="text"
              value={poTotalRupees}
              onChange={(e) => setPoTotalRupees(e.target.value)}
              placeholder="e.g. 254200.00"
              className={`mt-1.5 block w-full rounded-lg border px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 ${
                liveChecks.poTotalPaise === null ||
                (liveChecks.hasLineItems && !liveChecks.poMathsMatch)
                  ? 'border-rose-400 bg-rose-50/40 focus:border-rose-500 focus:ring-rose-500/20'
                  : 'border-slate-300 focus:border-brand-500 focus:ring-brand-500/20'
              }`}
            />
          </div>
        </div>
      </div>

      {/* Line Items Table */}
      <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">3. Line Items</h2>
            <p className="text-xs text-slate-500">
              Add, edit, or remove rows. Each row must satisfy Qty &times; Unit Price = Line Total (within ₹1).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLineItems((prev) => [...prev, emptyLineItem()])}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Line Item
          </button>
        </div>

        {lineItems.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
            No line items added. Click &ldquo;Add Line Item&rdquo; or upload a digital PDF.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">#</th>
                  <th className="px-3 py-2.5">SKU</th>
                  <th className="px-3 py-2.5">Description</th>
                  <th className="px-3 py-2.5">Qty</th>
                  <th className="px-3 py-2.5">Unit Price (₹)</th>
                  <th className="px-3 py-2.5">Line Total (₹)</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {lineItems.map((item, idx) => {
                  const rowError = liveChecks.rowErrors[idx];
                  return (
                    <React.Fragment key={idx}>
                      <tr className={rowError ? 'bg-rose-50/40' : ''}>
                        <td className="px-3 py-2 text-xs text-slate-500">{idx + 1}</td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={item.sku}
                            onChange={(e) => updateLineItem(idx, { sku: e.target.value })}
                            placeholder="MC-001"
                            className="w-28 rounded border border-slate-300 px-2 py-1 text-sm"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={item.description}
                            onChange={(e) => updateLineItem(idx, { description: e.target.value })}
                            placeholder="Item description"
                            className="w-full min-w-[200px] rounded border border-slate-300 px-2 py-1 text-sm"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min={1}
                            value={item.quantity}
                            onChange={(e) => updateLineItem(idx, { quantity: e.target.value })}
                            className="w-20 rounded border border-slate-300 px-2 py-1 text-sm"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={item.unitPriceRupees}
                            onChange={(e) =>
                              updateLineItem(idx, { unitPriceRupees: e.target.value })
                            }
                            placeholder="120.00"
                            className="w-28 rounded border border-slate-300 px-2 py-1 text-sm"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={item.lineTotalRupees}
                              onChange={(e) =>
                                updateLineItem(idx, { lineTotalRupees: e.target.value })
                              }
                              placeholder="60000.00"
                              className="w-32 rounded border border-slate-300 px-2 py-1 text-sm"
                            />
                            <button
                              type="button"
                              title="Recalculate Qty × Unit Price"
                              onClick={() => recalculateRowTotal(idx)}
                              className="rounded border border-slate-200 px-1.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                            >
                              Calc
                            </button>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setLineItems((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Delete row"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                      {rowError && (
                        <tr className="bg-rose-50/70">
                          <td colSpan={7} className="px-3 py-1.5 text-xs font-medium text-rose-700">
                            {rowError}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Validation & Submit Bar */}
      <div className="rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-1.5 text-sm">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                Calculated Line Sum:{' '}
                <strong className="text-slate-900">
                  {liveChecks.hasLineItems ? formatPaiseINR(liveChecks.sumLinePaise) : '—'}
                </strong>
              </span>
              <span>
                Printed PO Total:{' '}
                <strong className="text-slate-900">
                  {liveChecks.poTotalPaise !== null ? formatPaiseINR(liveChecks.poTotalPaise) : '—'}
                </strong>
              </span>
            </div>

            {!liveChecks.hasLineItems ? (
              <p className="text-xs font-medium text-amber-700">
                Line items not checked (no line items entered).
              </p>
            ) : liveChecks.poMathsMatch ? (
              <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                Line sum matches printed PO total.
              </p>
            ) : (
              <p className="flex items-center gap-1.5 text-xs font-semibold text-rose-700">
                <AlertCircle className="h-4 w-4" />
                Mismatch detected: Line sum ({formatPaiseINR(liveChecks.sumLinePaise)}) does not match printed PO total ({formatPaiseINR(liveChecks.poTotalPaise)}). Submission is blocked until fixed.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={saving || liveChecks.missing.length > 0}
              onClick={() => handleSave(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save as Draft'}
            </button>
            <button
              type="button"
              disabled={saving || !liveChecks.canSubmit}
              onClick={() => handleSave(true)}
              className="rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? 'Submitting...' : isEdit ? 'Save & Resubmit PO' : 'Submit PO for Approval'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
