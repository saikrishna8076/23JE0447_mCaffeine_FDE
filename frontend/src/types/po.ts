export type UserRole = 'creator' | 'approver';

export interface User {
  id: string;
  email: string;
  username: string;
  roles: UserRole[];
}

export type POStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';

export interface LineItem {
  id?: string;
  po_id?: string;
  sku: string;
  description: string;
  quantity: number;
  unit_price: number; // integer paise
  line_total: number; // integer paise
  sort_order?: number;
}

export interface ActionHistoryEntry {
  id: string;
  po_id: string;
  actor_id: string;
  actor_username: string;
  actor_roles: UserRole[];
  action: 'CREATE' | 'UPDATE' | 'SUBMIT' | 'RESUBMIT' | 'APPROVE' | 'REJECT';
  remark: string | null;
  created_at: string;
}

export interface ValidationReport {
  valid: boolean;
  errors: Array<{
    check: string;
    message: string;
    fields?: string[];
    items?: Array<{ row: number; field: string; message: string }>;
    calculated_total?: number;
    document_total?: number;
  }>;
  warnings: Array<{ check: string; message: string }>;
  fieldErrors: Record<string, string>;
  lineIssues: Array<{ row: number; field: string; message: string }>;
  checks: {
    required_fields: { status: 'PASS' | 'FAIL'; missing: string[] };
    valid_numbers: { status: 'PASS' | 'FAIL' };
    line_maths: { status: 'PASS' | 'FAIL' | 'NOT_CHECKED' };
    po_maths: {
      status: 'PASS' | 'FAIL' | 'NOT_CHECKED';
      message: string;
      calculated_total: number;
      document_total: number | null;
      totals_match: boolean;
    };
  };
}

export interface PurchaseOrder {
  id: string;
  po_number: string;
  po_date: string;
  vendor_name: string;
  po_total: number; // integer paise
  status: POStatus;
  created_by: string;
  creator_username: string | null;
  creator_email: string | null;
  pdf_url: string | null;
  extraction_method: 'text_layer' | 'manual' | 'ocr';
  created_at: string;
  updated_at: string;
  line_items: LineItem[];
  line_item_count?: number;
  validation?: ValidationReport;
  history?: ActionHistoryEntry[];
}

export interface PdfExtractResponse {
  readable: boolean;
  extraction_method: 'text_layer' | 'manual';
  message: string;
  readability_reason?: string;
  extracted: {
    po_number: string;
    po_date: string;
    vendor_name: string;
    po_total: number | null;
    line_items: LineItem[];
    extraction_method?: 'text_layer' | 'manual';
  };
  validation: ValidationReport | null;
  pdf_url: string | null;
  preview_url: string | null;
  storage_warning: string | null;
  duplicate_detected: boolean;
  duplicate_message: string | null;
}
