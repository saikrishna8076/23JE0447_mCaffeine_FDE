import type { ActionHistoryEntry, PdfExtractResponse, PurchaseOrder, User } from '../types/po';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000').replace(/\/$/, '');
const TOKEN_STORAGE_KEY = 'mcaffeine_po_jwt';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, message: string, code = 'API_ERROR', details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getStoredToken(): string | null {
  return sessionStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers
    });
  } catch {
    throw new ApiError(0, 'Unable to reach the server. Please check your connection.', 'NETWORK_ERROR');
  }

  let data: Record<string, unknown> = {};
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = (await response.json()) as Record<string, unknown>;
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      String(data.error || `Request failed with status ${response.status}`),
      String(data.code || 'API_ERROR'),
      data.details
    );
  }

  return data as T;
}

export interface PopayloadInput {
  po_number: string;
  po_date: string;
  vendor_name: string;
  po_total_paise: number;
  pdf_url?: string | null;
  extraction_method: 'text_layer' | 'manual' | 'ocr';
  submit?: boolean;
  line_items: Array<{
    sku: string;
    description: string;
    quantity: number;
    unit_price_paise: number;
    line_total_paise: number;
    sort_order: number;
  }>;
}

export const api = {
  async login(identifier: string, password: string): Promise<{ token: string; user: User }> {
    return request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password })
    });
  },

  async logout(): Promise<void> {
    try {
      await request('/api/auth/logout', { method: 'POST' });
    } finally {
      setStoredToken(null);
    }
  },

  async me(): Promise<{ user: User }> {
    return request('/api/auth/me');
  },

  async listPOs(params?: { scope?: 'mine' | 'approvals'; status?: string }): Promise<{ purchase_orders: PurchaseOrder[] }> {
    const query = new URLSearchParams();
    if (params?.scope) query.set('scope', params.scope);
    if (params?.status) query.set('status', params.status);
    const qs = query.toString();
    return request(`/api/pos${qs ? `?${qs}` : ''}`);
  },

  async getPO(id: string): Promise<{ purchase_order: PurchaseOrder }> {
    return request(`/api/pos/${id}`);
  },

  async createPO(payload: PopayloadInput): Promise<{ purchase_order: PurchaseOrder }> {
    return request('/api/pos', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  async updatePO(id: string, payload: PopayloadInput): Promise<{ purchase_order: PurchaseOrder }> {
    return request(`/api/pos/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  async submitPO(id: string): Promise<{ purchase_order: PurchaseOrder }> {
    return request(`/api/pos/${id}/submit`, {
      method: 'POST'
    });
  },

  async approvePO(id: string, remark?: string): Promise<{ purchase_order: PurchaseOrder }> {
    return request(`/api/pos/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ remark: remark || '' })
    });
  },

  async rejectPO(id: string, reason: string): Promise<{ purchase_order: PurchaseOrder }> {
    return request(`/api/pos/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
  },

  async getPOHistory(id: string): Promise<{ history: ActionHistoryEntry[] }> {
    return request(`/api/pos/${id}/history`);
  },

  async getPOPdfUrl(id: string): Promise<{ url: string; expiresIn: number }> {
    return request(`/api/pos/${id}/pdf`);
  },

  async extractPdf(file: File): Promise<PdfExtractResponse> {
    const formData = new FormData();
    formData.append('file', file);
    return request('/api/pdf/extract', {
      method: 'POST',
      body: formData
    });
  }
};
