# EkkamOne Business Management Portal
## Product Specification Document
**Version:** 1.0  
**Date:** June 2026  
**Company:** Ekkam BizTech

---

## 1. Executive Summary

EkkamOne Portal is an internal business management web application for Ekkam BizTech to track revenue, expenses, prospects/clients, and report key business KPIs. It is a single-tenant, internal tool that serves as the company's operational and financial nerve centre — enabling P&L visibility, forward planning, and investor reporting.

**Tech Stack:**
- **Frontend:** React JS
- **Backend:** Node.js (Express)
- **Database:** PostgreSQL
- **Charts:** Open-source (Recharts / Chart.js)

---

## 2. Modules Overview

| # | Module | Purpose |
|---|--------|---------|
| 1 | Finance — Revenue | Track and project revenue by type |
| 2 | Finance — Expenses | Track and project costs by category |
| 3 | Finance — P&L | Consolidated P&L view for the FY |
| 4 | Prospects & Clients | Track qualified leads through to clients |
| 5 | User Administration | Manage system users |
| 6 | Reports & KPIs | Investor-facing dashboards and metrics |

---

## 3. Module Specifications

---

### 3.1 Finance — Revenue

#### 3.1.1 Revenue Categories

| Category | Description |
|----------|-------------|
| Cloud Consulting | Advisory and strategy engagements |
| Cloud Migration | Lift-and-shift and re-platform projects |
| Cloud Greenfield Implementation | Net-new cloud builds |
| Data Engineering & Analytics | Data platform and BI services |
| Application Development | Custom software development |
| Managed Services — Infra | Ongoing infrastructure management |
| Platform Services | GTM platform offerings |
| Cloud Billing (Pass-through) | Cloud cost resell to clients |
| OEM Incentives | AWS, Azure, and other OEM rebates/credits |

#### 3.1.2 Data Capture

For each revenue item, capture:
- **Category** (from list above)
- **Client name** (linked to Clients module)
- **Month / Financial Year**
- **Actual amount** (entered as months close)
- **Projected amount** (forecast for future months)
- **Currency** (default: INR; support USD)
- **Notes / Description**
- **Invoice reference** (optional)

#### 3.1.3 Behaviours
- Users can enter actuals for past/current months
- Users can enter projections for any month in the FY
- Actuals override projections when entered
- System shows running total vs. FY target by category
- Support bulk import (CSV) as a future enhancement placeholder

---

### 3.2 Finance — Expenses

#### 3.2.1 Expense Categories

| Category | Description |
|----------|-------------|
| Salaries | Employee compensation |
| Partnership Fees | APN, MPN, and other partner fees |
| Capital Expenditure | Laptops, mobiles, hardware |
| Consultant Fees | Temporary/contract resources |
| Operational Expenses | ID cards, office stationery, misc |
| Software Licenses | O365, Apollo AI, and other SaaS tools |
| Cloud Consumption | Cloud services used internally |
| Training & Certification | Team upskilling costs |
| Travel & Entertainment | Business travel and client entertainment |
| Marketing Expenses | Events, advertising, collateral |

#### 3.2.2 Data Capture

For each expense item, capture:
- **Category** (from list above)
- **Vendor / Payee name**
- **Month / Financial Year**
- **Actual amount** (entered as incurred)
- **Budgeted amount** (planned amount)
- **Type:** Recurring | One-time
- **Currency** (default: INR)
- **Notes / Description**
- **Receipt / Invoice reference** (optional text field)

#### 3.2.3 Behaviours
- Users can plan budget for the full FY at the start of the year
- Actuals are entered as expenses are incurred
- System flags variance between actual and budget
- CapEx items are tracked separately with asset details (name, purchase date, useful life)

---

### 3.3 Finance — P&L View

The P&L module consolidates Revenue and Expenses to show the company's financial position.

#### 3.3.1 P&L Structure

```
Gross Revenue
  - Cloud Consulting
  - Cloud Migration
  - Greenfield Implementation
  - Data Engineering & Analytics
  - Application Development
  - Managed Services
  - Platform Services
  - Cloud Billing
  - OEM Incentives
─────────────────────────────
Total Revenue

Direct Costs
  - Salaries
  - Consultant Fees
  - Cloud Consumption (billable)
─────────────────────────────
Gross Profit
Gross Margin %

Indirect / Overhead Costs
  - Software Licenses
  - Partnership Fees
  - Operational Expenses
  - Marketing Expenses
  - Travel & Entertainment
  - Training & Certification
  - Capital Expenditure (amortised)
─────────────────────────────
EBITDA
Net Margin %
```

#### 3.3.2 Views
- **Monthly view:** single-month snapshot
- **YTD view:** Actuals accumulated from FY start to current month
- **Full FY view:** Actuals (closed months) + Projections (future months)
- **FY Comparison:** Side-by-side comparison across two financial years (future)

#### 3.3.3 Behaviours
- FY runs April–March (Indian financial year) — configurable
- All amounts shown in INR by default
- Export to CSV / PDF

---

### 3.4 Prospects & Clients

> **Note:** This is not a full CRM or pipeline management tool. It tracks qualified leads (prospects) through conversion to active clients.

#### 3.4.1 Prospect Record

Fields to capture when a prospect is first entered:

| Field | Type | Notes |
|-------|------|-------|
| Company Name | Text | Required |
| Contact Name | Text | Primary contact |
| Contact Email | Email | |
| Contact Phone | Text | |
| Opportunity Title | Text | Brief name for the opportunity |
| Opportunity Type | Dropdown | Cloud Consulting / Migration / Greenfield / Data / AppDev / Managed Services / Platform |
| Estimated Value | Currency | Expected contract value |
| Expected Close Date | Date | |
| Stage | Dropdown | Qualified Lead → Proposal Sent → Negotiation → Won → Lost |
| Source | Dropdown | Referral / Inbound / Outbound / Partner |
| Notes | Rich text | Background, context |
| Created Date | Auto | System-generated |
| Last Updated | Auto | System-generated |

#### 3.4.2 Conversion to Client

- When Stage is set to **Won**, the system promotes the record to a **Client**
- Client record inherits all prospect data
- Additional client fields:
  - Contract Start Date
  - Contract End Date
  - Contract Value (confirmed)
  - Contract Type: Fixed / T&M / Retainer
  - Account Manager (user in the system)
  - Active / Inactive status

#### 3.4.3 Linking to Revenue
- Revenue entries can be linked to a Client record
- Provides per-client revenue visibility

#### 3.4.4 Behaviours
- List view with search, filter by Stage, filter by Opportunity Type
- Timeline / history of stage changes per prospect
- Basic notes/comment thread per record

---

### 3.5 User Administration

#### 3.5.1 Scope
- Add, edit, and deactivate users
- No role-based access control required at launch — all authenticated users have full access
- Authentication: username + password only; MFA not required at launch

#### 3.5.2 User Record Fields

| Field | Notes |
|-------|-------|
| Full Name | |
| Email (username) | Unique; used to log in |
| Password | Bcrypt-hashed; never stored in plain text |
| Status | Active / Inactive |
| Created Date | Auto |

#### 3.5.3 Behaviours
- Admin can create new users and set initial password
- Admin can deactivate users (prevents login)
- Users can change their own password
- Session management: JWT tokens with configurable expiry (default 8 hours)

---

### 3.6 Reports & KPIs

Investor-facing dashboard showing key business metrics.

#### 3.6.1 Revenue KPIs

| KPI | Definition |
|-----|-----------|
| Total Revenue (YTD) | Actuals accumulated in current FY |
| Revenue Growth QoQ | % change between consecutive quarters |
| Revenue Growth YoY | % change vs. same period prior year |
| Revenue by Type 1 | Cloud vs. Data vs. Application (stacked bar) |
| Revenue by Type 2 | Billing vs. Services vs. Incentives (pie / donut) |
| Revenue by Client | Top clients by revenue contribution |
| Revenue Run Rate | Annualised from YTD actuals |
| Projected FY Revenue | Sum of actuals + projections |

#### 3.6.2 Cost KPIs

| KPI | Definition |
|-----|-----------|
| Average Headcount | Monthly average employee count |
| Average Salary | Total salary ÷ headcount |
| Salary Projection | Forecast salary burn for remaining FY |
| Expense by Category | Breakdown across all cost categories |

#### 3.6.3 Bottom Line KPIs

| KPI | Definition |
|-----|-----------|
| Gross Margin % | Gross Profit ÷ Revenue |
| Net Margin % | Net Profit ÷ Revenue |
| EBITDA | Earnings before interest, tax, depreciation, amortisation |

#### 3.6.4 Investment Tracking

| KPI | Definition |
|-----|-----------|
| Total Laptop Investment | Sum of CapEx for laptops |
| Training & Certification Spend | YTD training expenses |
| Productivity Tools Cost | O365, Claude, AntiGravity, etc. |

#### 3.6.5 Dashboard Behaviours
- Filterable by Financial Year and Month range
- All charts use open-source libraries (Recharts preferred)
- Printable / exportable view for investor presentations
- Data refreshes on page load (no real-time streaming required)

---

## 4. Data Model (High-Level)

```
users
  id, name, email, password_hash, status, created_at

revenue_entries
  id, category, client_id (nullable FK), month, fy_year,
  actual_amount, projected_amount, currency, notes, invoice_ref, created_by

expense_entries
  id, category, vendor_name, month, fy_year,
  actual_amount, budgeted_amount, type (recurring/one-time),
  currency, notes, receipt_ref, created_by

prospects
  id, company_name, contact_name, contact_email, contact_phone,
  opportunity_title, opportunity_type, estimated_value,
  expected_close_date, stage, source, notes, created_at, updated_at

clients
  id, prospect_id (FK), contract_start, contract_end,
  contract_value, contract_type, account_manager_id (FK users),
  status, created_at

capex_items
  id, expense_entry_id (FK), asset_name, purchase_date, useful_life_months

prospect_stage_history
  id, prospect_id (FK), from_stage, to_stage, changed_at, changed_by
```

---

## 5. API Structure (High-Level)

```
Auth
  POST   /api/auth/login
  POST   /api/auth/logout
  POST   /api/auth/change-password

Revenue
  GET    /api/revenue?fy=&month=&category=
  POST   /api/revenue
  PUT    /api/revenue/:id
  DELETE /api/revenue/:id

Expenses
  GET    /api/expenses?fy=&month=&category=
  POST   /api/expenses
  PUT    /api/expenses/:id
  DELETE /api/expenses/:id

P&L
  GET    /api/pl/summary?fy=&view=monthly|ytd|full

Prospects
  GET    /api/prospects?stage=&type=
  POST   /api/prospects
  PUT    /api/prospects/:id
  DELETE /api/prospects/:id
  POST   /api/prospects/:id/convert-to-client

Clients
  GET    /api/clients
  GET    /api/clients/:id
  PUT    /api/clients/:id

Reports
  GET    /api/reports/revenue-summary?fy=
  GET    /api/reports/expense-summary?fy=
  GET    /api/reports/kpis?fy=

Users (Admin)
  GET    /api/users
  POST   /api/users
  PUT    /api/users/:id
  DELETE /api/users/:id
```

---

## 6. UI / UX Guidelines

- **Layout:** Sidebar navigation + main content area
- **Navigation items:** Dashboard | Revenue | Expenses | P&L | Prospects & Clients | Reports | Admin
- **Responsive:** Desktop-first; mobile-readable (not mobile-optimised)
- **Theme:** Clean, professional; white background, dark sidebar, accent colour TBD (suggest Ekkam brand colour)
- **Tables:** Sortable columns, pagination (25 rows default)
- **Forms:** Inline validation, required field indicators
- **Dates:** All displayed in DD-MMM-YYYY format (e.g., 15-Jun-2026)
- **Currency:** INR with ₹ symbol; comma-formatted (e.g., ₹12,34,567)

---

## 7. Non-Functional Requirements

| Requirement | Target |
|-------------|--------|
| Concurrent users | ≤ 10 (internal tool) |
| Availability | Best-effort; no SLA required at launch |
| Hosting | Deployable on single server / VPS (e.g., AWS EC2 or Lightsail) |
| Backup | Daily DB backup to S3 or local |
| Security | HTTPS enforced; bcrypt passwords; JWT auth; no sensitive data encryption required beyond passwords |
| Logging | Server-side request logging (Morgan or similar) |
| Browser support | Chrome, Edge (latest 2 versions) |

---

## 8. Out of Scope (v1.0)

- Mobile application
- Role-based access control (RBAC)
- MFA / SSO
- Real-time notifications
- Email / Slack integrations
- Document upload / storage
- Multi-currency auto-conversion
- Full CRM with activity tracking
- Approval workflows
- Audit log UI (logs exist server-side)

---

## 9. Build Plan

### Phase 1 — Foundation (Weeks 1–2)
- Project scaffold: React (Vite) + Node/Express + PostgreSQL
- Authentication (login, JWT, change password)
- User Admin module
- Database schema and migrations
- Base UI layout and navigation

### Phase 2 — Finance Core (Weeks 3–5)
- Revenue entry and management
- Expense entry and management
- P&L summary view (monthly, YTD, full FY)
- Financial year configuration

### Phase 3 — Prospects & Clients (Weeks 6–7)
- Prospect CRUD with stage management
- Client conversion flow
- Stage history timeline
- Link revenue to clients

### Phase 4 — Reports & KPIs (Weeks 8–9)
- Investor dashboard
- All KPI calculations
- Charts (Recharts)
- Export to CSV

### Phase 5 — Polish & Deploy (Week 10)
- End-to-end testing
- Responsive polish
- Deployment (Docker + VPS or AWS)
- Seed data / demo data

---

## 10. Open Questions

| # | Question | Owner |
|---|----------|-------|
| 1 | What is the start month of the Financial Year? (Assume April — confirm) | Karthik |
| 2 | Should OEM incentives (AWS, Azure) be tracked separately per OEM? | Karthik |
| 3 | Is headcount tracked in the system or entered manually per month for KPI purposes? | Karthik |
| 4 | Should the system support multiple currencies with live FX conversion, or just record-keeping in original currency? | Karthik |
| 5 | Branding: logo and accent colours for the portal? | Karthik |
| 6 | Deployment target: which cloud / server environment? | Karthik |
| 7 | Should lost prospects be archived or permanently deletable? | Karthik |
