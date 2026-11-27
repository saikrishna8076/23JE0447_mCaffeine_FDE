# PEP Brands (mCaffeine / HYPHEN) — Purchase Order Management & Approval System

- **Full Name:** `[YOUR_FULL_NAME]`
- **Admission Number:** `[YOUR_ADMISSION_NUMBER]`
- **Assignment:** PEP Brands | Enterprise Engineering — FDE Technical Assignment
- **GitHub Repository:** `[GITHUB_REPO_URL]`
- **Live Frontend URL:** `[LIVE_FRONTEND_URL]`
- **Live Backend URL:** `[LIVE_BACKEND_URL]`
- **Health Endpoint:** `[LIVE_BACKEND_URL]/health`

---

## 1. Demo Login Credentials

All four demo users are seeded into PostgreSQL with `bcryptjs` password hashes (cost factor 10). Never use these credentials in production.

| Username | Email | Password | Role(s) | Purpose |
|---|---|---|---|---|
| `creator1` | `creator1@pepbrands.in` | `Mcaffeine@Creator1` | `creator` | Raises and submits POs |
| `creator2` | `creator2@pepbrands.in` | `Mcaffeine@Creator2` | `creator` | Verifies cross-creator isolation |
| `approver1` | `approver1@pepbrands.in` | `Mcaffeine@Approver1` | `approver` | Approves or rejects submitted POs |
| `lead1` | `lead1@pepbrands.in` | `Mcaffeine@Lead1` | `creator`, `approver` | Creates POs and approves others' POs; blocked from self-approval |

---

## 2. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, TypeScript, Tailwind CSS, React Router, Lucide Icons |
| Backend | Node.js (v24), Express 4, Zod, Multer |
| Database | PostgreSQL (Supabase PostgreSQL) via `pg` |
| Authentication | `bcryptjs` + JWT (`jsonwebtoken`), backend DB role resolution |
| File Storage | Supabase Storage (private bucket `po-pdfs` + short-lived signed URLs) |
| PDF Extraction | `pdf-parse` (L1 header + L2 line-item extraction with X/Y layout reconstruction) |
| Testing | Vitest + Supertest + PDFKit |
| Deployment | Vercel (Frontend) + Render (Backend) + Supabase (DB & Object Storage) |

---

## 3. Features Implemented

- **Authentication & Security (Core A):** Username/email + password login, `bcryptjs` hashing, JWT verification on every protected route, `/api/auth/me` authoritative DB role lookup, `/api/auth/logout`, Helmet security headers, strict CORS allowlist, and redacted structured logging.
- **Server-Side RBAC & Ownership (Core A):** Creators only see/edit their own `DRAFT` or `REJECTED` POs; Approvers see non-`DRAFT` POs and cannot edit PO content; `lead1` can create POs and approve other creators' POs, while self-approval/self-rejection is blocked with HTTP `403`.
- **State Machine & Append-Only Audit Log (Core A):** Server-enforced `DRAFT -> SUBMITTED -> APPROVED` and `SUBMITTED -> REJECTED -> SUBMITTED` transitions inside PostgreSQL transactions, atomic conditional approval (`WHERE id = $1 AND status = 'SUBMITTED'`), mandatory rejection reason, and an immutable `action_history` table protected by a PostgreSQL `BEFORE UPDATE OR DELETE` trigger.
- **Hosted Persistence, Storage & Health (Core B):** PostgreSQL schema with `BIGINT` integer paise (zero floating-point money calculations), `DATE` storage for `po_date`, `UNIQUE` constraint on `po_number`, Supabase private bucket storage with signed URL generation (`GET /api/pos/:id/pdf`), and `GET /health` returning `200` when DB is reachable and `503` when unreachable.
- **PDF Extraction L1 + L2 (Part 1):**
  - **L1 Header Extraction:** Extracts PO number (`PO Number`, `Order No.`, `P.O. #`, `Purchase Order No.`), PO date (`15-11-2026`, `15/11/2026`, `15.11.2026`, `15 Nov 2026` -> `YYYY-MM-DD`), vendor name, and PO total (`₹`, `Rs.`, `INR`, commas -> integer paise).
  - **L2 Line-Item Extraction:** Extracts SKU, multi-line descriptions, quantity, unit price, and line total in order, and populates an editable table with add/edit/delete/recalculate controls.
  - **Garbled / Scanned PDF Handling:** Detects unreadable/garbled text layers and returns `"This PDF cannot be read automatically. Please enter the Purchase Order details manually."` without filling garbage into the form.
  - **Server-Side Validation:** Validates required fields, positive numeric values, `quantity * unit_price = line_total` (±₹1), `SUM(line_totals) = po_total` (±₹1, or `"Line items not checked"` when empty), and duplicate PO number detection (`409 Conflict`).

---

## 4. Architecture & Request Journey

### Architecture Diagram

```mermaid
flowchart LR
    B["Browser (React + Vite + TS)"] -->|HTTPS + JWT| E["Express Backend (Render)"]
    E -->|Auth & RBAC Check| DB[("PostgreSQL (Supabase)")]
    E -->|Upload PDF / Signed URL| S[("Supabase Storage (Private Bucket)")]
    E -->|pdf-parse L1/L2| P["PDF Extraction & Validator"]
```

### Request Journey (Upload -> Extract -> Save/Submit)

```text
Browser
   |  POST /api/pdf/extract (multipart PDF + JWT)
   v
Express Backend
   |---> Authentication Middleware (JWT verify + SELECT roles FROM users)
   |---> File Validation (<= 5 MB, .pdf, application/pdf, %PDF- magic bytes)
   |---> PDF Extraction (pdf-parse layout reconstruction -> L1/L2 + readability check)
   |---> PostgreSQL (check duplicate po_number without leaking owner)
   |---> Supabase Storage (upload original PDF to private bucket + generate signed preview URL)
   v
JSON Response (extracted fields, validation report, pdf_url, duplicate flag)
   |
   v
Browser (Editable review form highlights warnings/mismatches; user saves DRAFT or submits)
```

---

## 5. Database Architecture

Defined in [`database/schema.sql`](database/schema.sql):

- `users (id, email, username, password_hash, roles TEXT[], created_at)`
- `purchase_orders (id, po_number UNIQUE, po_date DATE, vendor_name, po_total BIGINT, status, created_by, pdf_url, extraction_method, created_at, updated_at)`
- `line_items (id, po_id ON DELETE CASCADE, sku, description, quantity INTEGER, unit_price BIGINT, line_total BIGINT, sort_order)`
- `action_history (id, po_id, actor_id, action, remark, created_at)` with `trg_action_history_immutable` trigger blocking `UPDATE`/`DELETE`.

All monetary amounts (`po_total`, `unit_price`, `line_total`) are stored as integer **paise** (`1 INR = 100 paise`). Financial parsing and checks use pure integer/string arithmetic and never IEEE 754 floating-point math.

---

## 6. HTTP Status Choices & Authorization Code Locations

| Status | Meaning in This System | Where Enforced |
|---|---|---|
| `401 Unauthorized` | Missing, malformed, or expired JWT, or invalid login credentials | [`backend/src/middleware/auth.js`](backend/src/middleware/auth.js) (`authenticate`), [`backend/src/controllers/authController.js`](backend/src/controllers/authController.js) (`login`) |
| `403 Forbidden` | Authenticated user lacks required role, accesses another creator's PO, attempts to edit as an Approver, or attempts self-approval (`lead1` on own PO). `403` was chosen over `404` for unauthorized access to existing POs so authorization failures are explicit and auditable in API tests and logs. | [`backend/src/middleware/rbac.js`](backend/src/middleware/rbac.js) (`requireRole`, `assertCanViewPO`, `assertCanEditPO`, `assertCanSubmitPO`, `assertCanDecidePO`) |
| `404 Not Found` | PO UUID does not exist in PostgreSQL, or unknown API route | [`backend/src/services/poService.js`](backend/src/services/poService.js) (`fetchPORowWithCreator`), [`backend/src/middleware/errorHandler.js`](backend/src/middleware/errorHandler.js) (`notFoundHandler`) |
| `409 Conflict` | Duplicate `po_number` (PostgreSQL `UNIQUE` violation `23505` or pre-insert check), editing a `SUBMITTED`/`APPROVED` PO, or approving/rejecting a non-`SUBMITTED` PO | [`backend/src/services/poService.js`](backend/src/services/poService.js), [`backend/src/middleware/rbac.js`](backend/src/middleware/rbac.js), [`backend/src/middleware/errorHandler.js`](backend/src/middleware/errorHandler.js) |

---

## 7. PDF Readability Detection & OCR Roadmap

- **How readable PDFs are detected:** `assessTextReadability` in [`backend/src/services/pdfExtractor.js`](backend/src/services/pdfExtractor.js) checks (1) minimum 40 non-whitespace characters, (2) low ratio (<= 15%) of corrupted/non-ASCII/control characters, (3) at least 5 alphabetic words, (4) vowel plausibility on 4+ letter words (>= 70%) so short abbreviations (`Rs`, `Pvt`, `Ltd`, `ml`, `HSN`) pass while random font-encoding gibberish fails, and (5) at least 2 PO domain keywords (`purchase`, `order`, `po`, `date`, `vendor`, `sku`, `qty`, `total`, etc.).
- **Buffer pool fix:** `pdf-parse` (`v1.1.1`) embeds `pdf.js v1.10.100`, which misreads small Node.js `Buffer`s (< 4 KB) allocated on a shared `ArrayBuffer` slab (`byteOffset > 0`). We copy every upload into an isolated `new Uint8Array(buffer)` prior to parsing.
- **How OCR would be added:** When `assessTextReadability` returns `readable: false`, render each PDF page to a PNG image (e.g., via `pdf-to-img` or `pdftoppm`), run Tesseract OCR (`tesseract.js` or native `tesseract`) to recover text, and feed the OCR text into the same L1/L2 parser and server-side mathematical checks (`qty * unit_price = line_total`, `SUM = po_total`) to catch OCR digit errors (e.g., `8` vs `B`, `0` vs `O`, `1` vs `7`).

---

## 8. Sample PDF Test Results

- Automated Vitest suites ([tests/validation.test.js](tests/validation.test.js) and [tests/pdf.test.js](tests/pdf.test.js)) passed (`11/11` unit tests), verifying:
  - `sample_1_digital.pdf` / `sample_3_resent.pdf` layout (`PO-2026-001`, 5 line items including wrapped `MC-027`, ₹2,54,200.00 total, `Vendor` + `Delivery` two-column header row).
  - `sample_2_mismatch.pdf` layout (`PO-2026-003`, `P.O. #` label, `DD.MM.YYYY` date, `INR` currency, ₹1,24,500.00 line sum vs ₹1,42,500.00 printed total flagged and blocked).
  - `sample_4_garbled.pdf` garbled text layer (`×¸÷ ¿«°×¦¶...`) detected as unreadable (`extraction_method: "manual"`), returning the friendly manual-entry message without populating garbage.
- Note: Automated tests run against `PDFKit`-generated fixtures matching the exact layouts and text extracted from the 4 attached PDFs; end-to-end browser upload of the original `.pdf` files should also be verified against the live deployment.

---

## 9. Local Setup, Database Initialization & Tests

### Prerequisites
- Node.js 20+
- PostgreSQL 15+ (local or Supabase)
- Supabase project with a **private** Storage bucket named `po-pdfs`

### Environment Variables
Copy `.env.example` to `.env` (or `backend/.env` and `frontend/.env`):
- Backend: `PORT`, `NODE_ENV`, `CORS_ORIGIN`, `DATABASE_URL`, `DATABASE_SSL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_STORAGE_BUCKET`, `SIGNED_URL_EXPIRES_SECONDS`
- Frontend: `VITE_API_BASE_URL`

### Run Locally
```bash
# 1. Install dependencies
npm --prefix backend install
npm --prefix frontend install

# 2. Initialize PostgreSQL schema & seed demo users
npm run db:init
npm run db:seed

# 3. Start backend (http://localhost:4000) & frontend (http://localhost:5173)
npm run dev:backend
npm run dev:frontend
```

### Run Automated Tests
```bash
# Runs unit tests (validation + pdf). Set TEST_DATABASE_URL (or DATABASE_URL) to also run DB integration tests (auth, permissions, workflow).
npm test
```

---

## 10. Known Limitations, Free-Tier Considerations & Next Steps

- **OCR not enabled:** Scanned or garbled-font PDFs intentionally fall back to `manual` mode rather than running OCR.
- **Render free tier:** Spins down after 15 minutes of inactivity (30–60 s cold start on first request), has 512 MB RAM, and wipes local disk on restart (mitigated by storing all PDFs in Supabase Storage).
- **Supabase free tier:** Free projects pause after ~7 days of inactivity; resume from the Supabase Dashboard -> Project Settings -> Restore/Unpause project.
- **Future improvements:** Add Tesseract OCR fallback for scanned POs, GST/tax breakdown validation, email/Slack approval notifications, and CSV/ERP export for approved POs.
