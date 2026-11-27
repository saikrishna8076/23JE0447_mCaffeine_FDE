-- PEP Brands (mCaffeine / HYPHEN) Purchase Order Management & Approval System
-- PostgreSQL Schema (Supabase / PostgreSQL 15+)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users table
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    roles TEXT[] NOT NULL CHECK (array_length(roles, 1) >= 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Purchase Orders table (monetary values stored as integer paise)
CREATE TABLE IF NOT EXISTS purchase_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    po_number TEXT UNIQUE NOT NULL,
    po_date DATE NOT NULL,
    vendor_name TEXT NOT NULL,
    po_total BIGINT NOT NULL CHECK (po_total >= 0),
    status TEXT NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED')),
    created_by UUID NOT NULL REFERENCES users(id),
    pdf_url TEXT,
    extraction_method TEXT CHECK (extraction_method IN ('text_layer', 'manual', 'ocr')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Line Items table (monetary values stored as integer paise)
CREATE TABLE IF NOT EXISTS line_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    po_id UUID NOT NULL REFERENCES purchase_orders(id)
        ON DELETE CASCADE,
    sku TEXT NOT NULL,
    description TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price BIGINT NOT NULL CHECK (unit_price > 0),
    line_total BIGINT NOT NULL CHECK (line_total > 0),
    sort_order INTEGER NOT NULL DEFAULT 0
);

-- 4. Action History table (append-only audit log)
CREATE TABLE IF NOT EXISTS action_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    po_id UUID NOT NULL REFERENCES purchase_orders(id),
    actor_id UUID NOT NULL REFERENCES users(id),
    action TEXT NOT NULL CHECK (action IN ('CREATE', 'UPDATE', 'SUBMIT', 'RESUBMIT', 'APPROVE', 'REJECT')),
    remark TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for query performance
CREATE INDEX IF NOT EXISTS idx_purchase_orders_created_by ON purchase_orders(created_by);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_status ON purchase_orders(status);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_created_at ON purchase_orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_line_items_po_id_sort ON line_items(po_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_action_history_po_id_created ON action_history(po_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_action_history_actor_id ON action_history(actor_id);

-- Enforce append-only immutability on action_history for ordinary UPDATE/DELETE operations
CREATE OR REPLACE FUNCTION prevent_action_history_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'action_history is append-only: % operations are not permitted', TG_OP;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_action_history_immutable ON action_history;
CREATE TRIGGER trg_action_history_immutable
BEFORE UPDATE OR DELETE ON action_history
FOR EACH ROW
EXECUTE FUNCTION prevent_action_history_mutation();
