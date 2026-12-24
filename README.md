# CloudBase School ERP — Multi-Tenant PostgreSQL POC

A full-stack **multi-tenant School ERP Proof of Concept** built with **React 19 + Vite**, **Vanilla CSS**, **Express 5**, and **PostgreSQL 16** using **`FORCE ROW LEVEL SECURITY` (RLS)** for strict database-level tenant isolation — designed for seamless deployment to **Google Cloud Run + Cloud SQL for PostgreSQL** (`asia-south1` Mumbai).

## Included Modules
1. **Super Admin Console & Tenant Onboarding** — Platform KPIs (schools, students, teachers, MRR), atomic school + admin + starter classes onboarding, plan/status updates, tenant impersonation, and a live **PostgreSQL RLS Isolation Proof** modal.
2. **School Admin Dashboard** — School KPIs, 7-day attendance trend chart, fee status breakdown chart, recent payments, upcoming exams, and quick actions.
3. **Students** — Full CRUD, class/search filtering, attendance %, fee dues, and Student Profile modal (attendance, invoices, exam grades).
4. **Teachers & Classes** — Faculty CRUD, department filter, subject badges, salaries, and class/section creation.
5. **Attendance** — Class/date daily roll call sheet (`Present`, `Absent`, `Late`, `Excused`), "Mark All Present", remarks, and cumulative attendance % summary.
6. **Fees & Receipts** — Individual & bulk class-wide invoice generation, payment recording (UPI/Bank/Cash/Card/Cheque), auto-computed status (`paid`/`partial`/`pending`/`overdue`), and printable Fee Receipts (INR ₹).
7. **Exams & Grades** — Exam scheduling, marks entry sheet with automatic CBSE-style grading (`A1`–`E`), pass/fail indicators, and printable Student Report Cards.

## Multi-Tenancy Architecture (PostgreSQL RLS)
- **Pooled shared database** with `tenant_id UUID NOT NULL REFERENCES tenants(id)` on every tenant-scoped table.
- **Non-superuser DB role (`erp_app`)** so PostgreSQL enforces `FORCE ROW LEVEL SECURITY` on every query.
- Every API request runs inside a transaction using `SET LOCAL app.current_tenant_id = '<uuid>'` (see [`server/db.js`](server/db.js)), preventing context leaks across pooled connections.

## Demo Login Credentials
| Role / School | Email | Password |
| :--- | :--- | :--- |
| **Super Admin (Platform)** | `superadmin@cloudbase-erp.in` | `Admin@123` |
| **Delhi Public Academy (CBSE · Bengaluru)** | `admin@dpa.edu.in` | `School@123` |
| **St. Xavier's Convent (ICSE · Pune)** | `admin@sxc.edu.in` | `School@123` |
| **Green Valley Intl. (State · Hyderabad)** | `admin@gvi.edu.in` | `School@123` |

## Live Shareable Browser Demo (GitHub Pages)
This repo includes a self-contained, colourful interactive preview in [`docs/index.html`](docs/index.html) (using in-browser demo state mirroring the PostgreSQL schema). To share a free public link without setting up a server:
1. Open **Settings → Pages** in this GitHub repository.
2. Under **Build and deployment**, select **Deploy from a branch** → **`main`** → **`/docs`** → **Save**.
3. Your live demo will be available at `https://deyprashant79.github.io/school-erp-poc/`.

## Run Full-Stack Locally (Real PostgreSQL 16 + RLS)
```bash
# 1. Start PostgreSQL 16
docker compose up -d

# 2. Configure env & install dependencies
cp .env.example .env
npm install

# 3. Apply schema, RLS policies, and seed data
npm run db:init

# 4. Build & run (or run `npm run server` + `npm run dev` in two terminals)
npm run build
npm start
```
Open `http://localhost:3001` (production bundle served by Express) or `http://localhost:5173` (Vite dev server).

## Deploy to Google Cloud Run + Cloud SQL (`asia-south1`)
```bash
# 1. Create a Cloud SQL PostgreSQL 16 instance in Mumbai (asia-south1)
gcloud sql instances create school-erp-db \
  --database-version=POSTGRES_16 \
  --tier=db-f1-micro \
  --region=asia-south1

gcloud sql databases create school_erp --instance=school-erp-db

# 2. Run db/schema.sql & db/init.js against Cloud SQL (via Cloud SQL Auth Proxy)

# 3. Deploy the multi-stage container to Cloud Run
gcloud run deploy cloudbase-school-erp \
  --source . \
  --region asia-south1 \
  --add-cloudsql-instances=PROJECT_ID:asia-south1:school-erp-db \
  --set-env-vars="DATABASE_URL=postgres://erp_app:STRONG_PASS@/school_erp?host=/cloudsql/PROJECT_ID:asia-south1:school-erp-db,JWT_SECRET=STRONG_SECRET" \
  --allow-unauthenticated
```
