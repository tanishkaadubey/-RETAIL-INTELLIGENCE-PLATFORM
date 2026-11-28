# ⚡ AI-Based Forecasting & Product Recommendations
## Multi-Store Retail Performance Dashboard — FINAL SYSTEM DESIGN v4.0

> [!IMPORTANT]
> **This is the ONE document every team member reads before writing a single line of code.**
> Version 4.0 — Finalized. Stack is locked. Schema is locked. API contracts are locked.
> Changes require Team Lead approval and must be announced in the team group.

---

## ✅ Your Question Answered First

> *"Update wali file se kaam chalega ya nahi?"*

**Yes — your updated design is complete and sufficient for v1.**
Here is what is locked, and what will be added in v2:

| Topic | v1 (Build Now) | v2 (Future) |
|---|---|---|
| Backend | Django 5 + DRF ✅ | — |
| ML Service | FastAPI (Prophet + FP-Growth) ✅ | — |
| Database | PostgreSQL ✅ | — |
| Frontend | React 18 + Tailwind + Recharts ✅ | — |
| Auth | JWT (SimpleJWT) ✅ | — |
| Background Jobs | On-demand (triggered on page load) ✅ | Redis + Celery Beat |
| Notifications | In-app alerts only ✅ | Email (Anymail) + SMS (Twilio) |
| Deployment | Local dev only ✅ | Docker Compose |
| Data Volume | Academic dataset (CSV upload) ✅ | Live POS integration |

> [!TIP]
> The code is structured so v2 additions **do not require rewriting anything**. Redis/Celery slots right into the existing alerts architecture. This was designed deliberately.

---

## 1. 🎯 Five Things v1 Must Demonstrate

| # | Feature | "Done" Means |
|---|---|---|
| 1 | **Login + Role-Based Access** | Admin sees all stores; StoreManager sees only their store |
| 2 | **CSV Upload + Validation** | Sales data saved to DB; error report returned |
| 3 | **Multi-Store Dashboard** | KPIs, trend chart, store comparison, top products visible |
| 4 | **Sales Forecasting** | Prophet shows 30-day prediction per store with confidence bands |
| 5 | **Product Recommendations** | FP-Growth shows "bought together" pairs per store |

> Basic in-app alerts = **bonus** — implement after the 5 above are stable and tested.

---

## 2. 🔒 Locked Tech Stack

| Layer | Technology | Why |
|---|---|---|
| **Frontend** | React 18 + Tailwind CSS | Fast UI, modern, good ecosystem |
| **Charts** | Recharts | Declarative, good with React |
| **State** | Zustand | Lightweight, no boilerplate |
| **Backend** | Django 5 + DRF | Batteries-included, great admin panel |
| **ML Service** | FastAPI (port 8001) | ML code isolated, separately testable |
| **Forecasting** | Facebook Prophet | Handles seasonality, gaps, no tuning needed |
| **Recommendations** | mlxtend FP-Growth | Association rules, basket analysis |
| **Database** | PostgreSQL 16 | Reliable, great for aggregations |
| **Auth** | JWT (SimpleJWT) | Stateless, standard |
| **Inter-service** | httpx | Django calls FastAPI over HTTP |

### 🔄 Deferred to v2 — Do NOT add in v1

| Technology | Why Deferred |
|---|---|
| Redis | Not needed at academic data volume |
| Celery + Celery Beat | Alerts work fine on-demand for v1 |
| Email / SMS | In-app alerts are enough for v1 |
| Docker Compose | Add only if local setup is painful |
| Viewer/Analyst role | Admin + StoreManager covers v1 |
| Live POS integration | CSV upload is sufficient for v1 |

---

## 3. 🏗 System Architecture

### Full Architecture Diagram

```mermaid
flowchart TD
    subgraph INPUT["🏪 Data Sources (v1: CSV Upload)"]
        S1["Store A — CSV"]
        S2["Store B — CSV"]
        S3["Store C — CSV"]
    end

    subgraph M1["📥 Module 1 — Data Ingestion\n(Django View + PostgreSQL)"]
        UPLOAD["CSV Upload Endpoint"]
        VALIDATE["Validation & Cleaning"]
        PG[("PostgreSQL\nMain Database")]
    end

    subgraph M2["🤖 Module 2 — AI Engine\n(FastAPI :8001)"]
        FCAST["Prophet\nForecasting"]
        RECO["FP-Growth\nRecommendations"]
    end

    subgraph M6["🔐 Module 6 — Auth\n(Django + JWT)"]
        AUTH["JWT Auth\nAdmin / StoreManager"]
    end

    subgraph M5["🔔 Module 5 — Alerts\n(Django — on-demand)"]
        ALERTCHECK["Alert Check\non Dashboard Load"]
        ALERTDB["Alert Records\nin PostgreSQL"]
    end

    subgraph DJANGO["⚙️ Django Backend :8000"]
        API["DRF API Layer\nDashboard · Forecast · Reco · Alerts"]
    end

    subgraph M3M4["📊 Module 3+4 — React Frontend :3000"]
        DASH["Multi-Store Dashboard\n+ KPIs + Charts"]
        RECUI["Recommendations Panel"]
        ALERTUI["In-App Alerts View"]
        AUTHUI["Login Page"]
    end

    S1 & S2 & S3 -->|CSV file| UPLOAD
    UPLOAD --> VALIDATE --> PG
    PG --> API
    PG --> FCAST
    PG --> RECO
    FCAST --> API
    RECO --> API
    AUTH --> API
    ALERTCHECK --> ALERTDB --> API
    API -->|JSON| DASH & RECUI & ALERTUI
    AUTHUI --> AUTH
```

### Data Flow (Step-by-Step)

```mermaid
sequenceDiagram
    participant User as 👤 User
    participant React as React :3000
    participant Django as Django :8000
    participant DB as PostgreSQL
    participant ML as FastAPI :8001

    User->>React: Login
    React->>Django: POST /api/auth/login/
    Django-->>React: access_token + refresh_token

    User->>React: Open Dashboard
    React->>Django: GET /api/dashboard/store/1/ (Bearer token)
    Django->>DB: Aggregate KPIs from SALES
    Django->>ML: GET /forecast/1/?days=30
    ML->>DB: Read historical sales
    ML-->>Django: forecast JSON
    Django-->>React: KPIs + forecast combined

    User->>React: Upload CSV
    React->>Django: POST /api/data/upload/ (CSV file)
    Django->>Django: Validate columns & values
    Django->>DB: INSERT cleaned sales rows
    Django-->>React: {success: true, rows_inserted: 450}
```

---

## 4. 🗄 Final Database Schema

```mermaid
erDiagram
    USERS {
        int id PK
        string name
        string email
        string password_hash
        string role
        int store_id FK
        datetime created_at
    }

    STORES {
        int id PK
        string name
        string location
        string region
        bool is_active
        datetime created_at
    }

    PRODUCTS {
        int id PK
        string name
        string category
        decimal price
        int store_id FK
        bool is_active
    }

    SALES {
        int id PK
        string transaction_id
        int store_id FK
        int product_id FK
        int quantity
        decimal amount
        date sale_date
        datetime created_at
    }

    TARGETS {
        int id PK
        int store_id FK
        int month
        int year
        decimal target_revenue
        decimal target_units
        int set_by FK
        datetime created_at
    }

    FORECASTS {
        int id PK
        int store_id FK
        date forecast_date
        decimal predicted_revenue
        decimal lower_bound
        decimal upper_bound
        datetime generated_at
    }

    RECOMMENDATIONS {
        int id PK
        int store_id FK
        int antecedent_product_id FK
        int consequent_product_id FK
        decimal support
        decimal confidence
        decimal lift
        datetime generated_at
    }

    ALERTS {
        int id PK
        int store_id FK
        string alert_type
        string message
        string severity
        bool is_read
        datetime triggered_at
    }

    STORES ||--o{ SALES : "has"
    STORES ||--o{ PRODUCTS : "sells"
    STORES ||--o{ TARGETS : "has"
    STORES ||--o{ FORECASTS : "has"
    STORES ||--o{ RECOMMENDATIONS : "has"
    STORES ||--o{ ALERTS : "triggers"
    PRODUCTS ||--o{ SALES : "includes"
    USERS ||--o{ STORES : "manages"
```

### ⚠️ DB Rules — No Exceptions

| Rule | Detail |
|---|---|
| `DecimalField` for all money | `DecimalField(max_digits=12, decimal_places=2)` — NEVER `FloatField` |
| `transaction_id` in SALES | Required for FP-Growth basket building |
| Unique on TARGETS | `unique_together = ['store_id', 'month', 'year']` |
| Unique on ALERTS | Prevent duplicate daily alerts per store + type |
| Avg Transaction Value | `SUM(amount) / COUNT(DISTINCT transaction_id)` — NOT total rows |

### Sample CSV Format (Electrical Products Domain)

```csv
transaction_id,store_id,sale_date,product_id,quantity,amount
TXN001,1,2024-01-15,101,2,1500.00
TXN001,1,2024-01-15,102,1,800.00
TXN002,1,2024-01-15,103,3,2100.00
TXN003,1,2024-01-16,101,1,750.00
TXN003,1,2024-01-16,104,2,1200.00
```

> `TXN001` had product 101 + 102 together → FP-Growth sees this as a basket.
> Examples for electrical: Wire + Switch + Plug bought together → recommend bundle.

---

## 5. 🧩 Module Specifications

---

### 📥 Module 1 — Data Ingestion & Storage

**Owner:** Backend Dev 1
**Timeline:** Phase 1–2 (Weeks 1–3)
**Branch:** `feature/module-1`

#### What It Does
- Accepts CSV file upload from React frontend
- Validates required columns, types, and referential integrity
- Saves valid rows to PostgreSQL `SALES` table
- Returns upload summary: rows accepted, rows rejected, rejection reasons

#### Required CSV Columns
| Column | Type | Validation |
|---|---|---|
| `transaction_id` | string | Required, non-empty |
| `store_id` | int | Must match existing store |
| `sale_date` | date | Format: YYYY-MM-DD |
| `product_id` | int | Must match existing product |
| `quantity` | int | Must be > 0 |
| `amount` | decimal | Must be > 0 |

#### Sub-task Checklist
- [ ] `POST /api/data/upload/` — accept multipart/form-data (file + store_id)
- [ ] `validators.py` — column check, type check, referential integrity
- [ ] Insert valid rows, collect invalid rows with reasons
- [ ] `GET /api/data/uploads/` — upload history
- [ ] Create sample CSV for 3 stores (100+ rows, 4+ weeks of data)

#### Key Files
```
backend/apps/data_ingestion/
  views.py         ← CSV upload handler
  validators.py    ← All validation rules
  serializers.py
  urls.py
```

---

### 🤖 Module 2 — AI/ML Engine (FastAPI)

**Owner:** ML Engineer
**Timeline:** Phase 4 (Weeks 5–7)
**Branch:** `feature/module-2a`, `feature/module-2b`

> [!NOTE]
> ML code lives in a **standalone FastAPI service** (not inside Django). Django calls FastAPI over HTTP using `httpx`. This keeps ML code isolated, testable, and upgradeable without touching Django.

#### Sub-Module 2A — Sales Forecasting (Prophet)

```
Input  : store_id + historical daily revenue from PostgreSQL
Output : predicted_revenue per day for next N days
         + lower_bound + upper_bound (confidence interval)

Workflow:
  1. FastAPI receives GET /forecast/{store_id}?days=30
  2. Query DB (SQLAlchemy) for that store's daily revenue
  3. Build Prophet DataFrame (ds=date, y=revenue)
  4. Fit model → generate future dataframe → predict
  5. Save predictions to FORECASTS table
  6. Return JSON response

Model file: saved as trained_models/store_{id}_prophet.pkl
Retrain:    POST /forecast/{store_id}/generate/ (manual trigger)
```

**Why Prophet?**
- Handles weekly/monthly seasonality (electrical has strong seasonal demand — fans, heaters, ACs)
- Works with gaps in data (store closures, holidays)
- Confidence intervals built-in
- No hyperparameter tuning needed to get decent results
- Needs minimum 2–4 weeks of daily data

#### Sub-Module 2B — Product Recommendations (FP-Growth)

```
Input  : Transaction baskets per store
         Grouped from SALES by transaction_id

Example for Electrical Products:
  TXN001 → [Wire_1.5mm, MCB_16A, Switch_modular]
  TXN002 → [Wire_1.5mm, Plug_top, Extension_board]
  TXN003 → [LED_bulb, Wire_1.5mm, Ceiling_fan]

Output : Association rules: antecedent → consequent
         with support, confidence, lift scores

Workflow:
  1. FastAPI receives POST /recommend/{store_id}/generate/
  2. Query DB → group products by transaction_id
  3. One-hot encode baskets (mlxtend TransactionEncoder)
  4. Run FP-Growth (min_support=0.02)
  5. Generate association rules (min_confidence=0.3, min_lift=1.0)
  6. Save top rules to RECOMMENDATIONS table
  7. GET /recommend/{store_id}/ → return saved rules
```

> [!IMPORTANT]
> FP-Growth **requires** `transaction_id` in the SALES table. Without it, you cannot build baskets. This is why `transaction_id` is a required CSV column in Module 1.

#### FastAPI Endpoints
```
GET  /forecast/{store_id}/?days=30       → Stored or fresh forecast
POST /forecast/{store_id}/generate/      → Run Prophet, save results
GET  /forecast/{store_id}/accuracy/      → MAPE on held-out dates
GET  /recommend/{store_id}/              → Stored recommendation rules
GET  /recommend/product/{product_id}/    → "Also bought with" this product
POST /recommend/{store_id}/generate/     → Run FP-Growth, save results
GET  /health/                            → Service health check
```

#### Key Files
```
ml_service/
  main.py
  routers/
    forecast.py
    recommendations.py
  core/
    prophet_model.py      ← fit + predict logic
    fpgrowth_model.py     ← basket building + rules
    model_store.py        ← save/load .pkl
  database.py             ← SQLAlchemy connection
  schemas.py              ← Pydantic models
  trained_models/         ← .pkl files (gitignored)
  requirements.txt
```

---

### 📊 Module 3 — Multi-Store Dashboard (Frontend)

**Owner:** Frontend Dev
**Timeline:** Phase 3 (Weeks 4–6)
**Branch:** `feature/module-3`

#### Pages
```
/login                     → Login form
/dashboard                 → All-stores overview (Admin only)
/dashboard/:store_id       → Single store deep-dive
/compare                   → Side-by-side store comparison
/admin                     → User & store management (Admin only)
```

#### Dashboard Components
| Component | Data Source | Chart Type |
|---|---|---|
| `<KPICard>` | Today revenue, units sold, avg tx value | Stat card |
| `<TargetProgressBar>` | Target vs MTD revenue % | Progress bar |
| `<SalesTrendChart>` | Daily sales + forecast overlay | Line chart |
| `<StoreComparisonChart>` | Revenue per branch | Bar chart |
| `<TopProductsTable>` | Product revenue rank | Sortable table |
| `<DateRangePicker>` | Filter all data | Date picker |
| `<StoreSwitcher>` | Switch active store | Dropdown |
| `<AlertBell>` | Unread alert count | Icon badge |

> [!NOTE]
> **Footfall KPI is NOT included.** The dataset has no reliable footfall source. Remove it from KPI cards.

#### Zustand State Stores
```javascript
useAuthStore()       → { user, role, store_id, token }
useDashboardStore()  → { kpis, dailySales, topProducts, loading }
useForecastStore()   → { forecastData, accuracy }
useAlertStore()      → { alerts, unreadCount }
```

---

### 🛍 Module 4 — Recommendations Interface (Frontend)

**Owner:** Frontend Dev (same codebase as Module 3)
**Timeline:** Phase 4 (Weeks 6–7)
**Branch:** `feature/module-4`

#### Components
```
<RecommendationPanel>
  → Top 10 rules for selected store
  → Each rule: "Wire 1.5mm → MCB 16A" with confidence % + lift badge
  → Filter by product category

<CrossSellSuggestions>
  → Select a product → see what pairs with it
  → Useful for store managers deciding promotions

<ProductPerformanceRanking>
  → Table: product | total sales | units | recommendation frequency
  → Sortable by any column
```

---

### 🔔 Module 5 — In-App Alerts

**Owner:** Backend Dev 2
**Timeline:** Phase 5 (Week 7–8) — after Modules 1–4 work
**Branch:** `feature/module-5`

> [!NOTE]
> **v1 scope is simplified.** No Celery Beat, no email, no SMS. Alerts are computed when the dashboard loads or on manual trigger. Celery-based scheduler added in v2.

#### Alert Types for v1
| Alert | Trigger | Severity |
|---|---|---|
| Revenue Drop | Today's revenue < 80% of daily target | 🔴 High |
| Monthly Target Risk | MTD pace will miss monthly target by > 15% | 🟡 Medium |
| Forecast Miss | Actual deviates > 25% from forecast | 🟡 Medium |

#### How Alerts Work (v1)
```
When dashboard loads:
  Django dashboard service → runs alert check →
    compares today_revenue vs target →
    if threshold breached → creates Alert record in DB (if not already exists for today) →
    API returns active alerts with dashboard response

React shows:
  → Red/yellow badge on AlertBell icon
  → AlertList panel showing message + severity
  → Mark as read (PATCH /api/alerts/{id}/read/)
```

#### Key Files
```
backend/apps/alerts/
  models.py      ← Alert model
  rules.py       ← Threshold comparison logic
  views.py       ← CRUD endpoints
  urls.py
```

---

### 🔐 Module 6 — Auth & Role-Based Access

**Owner:** Backend Dev 2
**Timeline:** Phase 1 (Weeks 1–2) — **build this FIRST**
**Branch:** `feature/module-6`

#### Roles (v1)
```
Admin
  ✅ View all stores
  ✅ Set/edit targets for any store
  ✅ Create and manage users
  ✅ Upload CSV for any store
  ✅ Access Django Admin panel (/admin/)

StoreManager
  ✅ View their assigned store(s) only
  ✅ View recommendations for their store
  ✅ View and dismiss alerts for their store
  ✅ Upload CSV for their own store
  ❌ Cannot view other stores
  ❌ Cannot manage users
```

> [!IMPORTANT]
> **Enforce permissions in Django API views** using DRF permission classes. Hiding a React page is NOT enough — API must reject unauthorized requests with 403.

#### JWT Flow
```
1. POST /api/auth/login/   →  {access, refresh}
2. React stores access token in memory (NOT localStorage)
3. Every API call: Authorization: Bearer <access_token>
4. Django validates token + checks role via permission class
5. POST /api/auth/refresh/ →  new access token (every 15 min)
6. POST /api/auth/logout/  →  blacklist refresh token
```

#### Key Files
```
backend/apps/authentication/
  models.py        ← Custom User model (extends AbstractUser)
  views.py         ← Login, logout, refresh, me
  serializers.py
  permissions.py   ← IsAdmin, IsStoreManager permission classes
  urls.py
```

---

## 6. 🔗 Complete API Contract

### Auth
```
POST  /api/auth/login/        Body: {email, password}      → {access, refresh}
POST  /api/auth/refresh/      Body: {refresh}              → {access}
POST  /api/auth/logout/       Body: {refresh}              → 204
GET   /api/auth/me/                                        → {id, name, role, store_id}
```

### Data Upload
```
POST  /api/data/upload/       Body: multipart/form-data (file, store_id)
                              → {success, rows_inserted, rows_rejected, errors[]}
GET   /api/data/uploads/      → [{store_id, filename, rows, uploaded_at}]
```

### Dashboard
```
GET   /api/dashboard/overview/
      → {stores: [{id, name, today_revenue, mtd_revenue, target, achievement_pct, alert_count}]}

GET   /api/dashboard/store/{store_id}/
      Query: ?start=YYYY-MM-DD&end=YYYY-MM-DD
      → {kpis, daily_sales[], top_products[], active_alerts[]}

GET   /api/dashboard/compare/
      Query: ?stores=1,2,3&period=this_month
      → {comparison: [{store_id, name, revenue, units, avg_tx_value, achievement_pct}]}

GET   /api/dashboard/kpis/{store_id}/
      → {today_revenue, mtd_revenue, target_revenue, achievement_pct, avg_transaction_value, total_units}

GET   /api/dashboard/top-products/{store_id}/
      Query: ?limit=10
      → [{product_id, name, category, total_revenue, units_sold}]
```

### Forecasting (Django proxies to FastAPI)
```
GET   /api/forecast/{store_id}/
      Query: ?days=30
      → {forecast: [{date, predicted_revenue, lower_bound, upper_bound}], accuracy_mape}

POST  /api/forecast/{store_id}/generate/
      → {status: "generated", records_saved: 30}
```

### Recommendations (Django proxies to FastAPI)
```
GET   /api/recommendations/{store_id}/
      → {rules: [{antecedent, consequent, confidence, lift, support}]}

GET   /api/recommendations/product/{product_id}/
      → {also_bought: [{product_id, name, confidence, lift}]}

POST  /api/recommendations/{store_id}/generate/
      → {status: "generated", rules_saved: 42}
```

### Targets
```
GET   /api/targets/{store_id}/         → [{id, month, year, target_revenue, target_units}]
POST  /api/targets/                    Body: {store_id, month, year, target_revenue, target_units}
PUT   /api/targets/{id}/               Body: {target_revenue, target_units}
DELETE /api/targets/{id}/
```

### Alerts
```
GET   /api/alerts/
      Query: ?store_id=1&is_read=false
      → [{id, alert_type, message, severity, triggered_at, is_read}]

PATCH /api/alerts/{id}/read/           → {is_read: true}
POST  /api/alerts/mark-all-read/       Body: {store_id}  → 200 OK
```

### Admin (Admin role only)
```
GET   /api/admin/stores/               → List all stores
POST  /api/admin/stores/               Body: {name, location, region}
PUT   /api/admin/stores/{id}/
GET   /api/admin/users/                → List all users
POST  /api/admin/users/                Body: {name, email, password, role, store_id}
PUT   /api/admin/users/{id}/           Body: {role, store_id}
```

---

## 7. 📁 Final Folder Structure

```
retail-dashboard/                    ← GitHub root repo
│
├── 📂 backend/                      ← Django (port 8000)
│   ├── config/
│   │   ├── settings/
│   │   │   ├── base.py              ← Shared Django settings
│   │   │   ├── development.py       ← Local dev overrides
│   │   │   └── production.py
│   │   ├── urls.py                  ← Root URL config
│   │   └── wsgi.py
│   │
│   ├── apps/
│   │   ├── authentication/          ← Module 6
│   │   │   ├── models.py            ← Custom User model
│   │   │   ├── views.py             ← Login, logout, refresh, me
│   │   │   ├── serializers.py
│   │   │   ├── permissions.py       ← IsAdmin, IsStoreManager
│   │   │   └── urls.py
│   │   │
│   │   ├── stores/                  ← Store + Product management
│   │   │   ├── models.py            ← Store, Product models
│   │   │   ├── views.py
│   │   │   ├── serializers.py
│   │   │   └── urls.py
│   │   │
│   │   ├── data_ingestion/          ← Module 1
│   │   │   ├── models.py            ← Sales model lives here
│   │   │   ├── views.py             ← CSV upload endpoint
│   │   │   ├── validators.py        ← All validation rules
│   │   │   ├── serializers.py
│   │   │   └── urls.py
│   │   │
│   │   ├── dashboard/               ← Module 3 API
│   │   │   ├── views.py             ← overview, store detail, compare, kpis
│   │   │   ├── services.py          ← KPI aggregation SQL queries
│   │   │   ├── serializers.py
│   │   │   └── urls.py
│   │   │
│   │   ├── forecasting/             ← Django proxy to FastAPI
│   │   │   ├── views.py             ← Calls FastAPI, returns data to React
│   │   │   ├── services.py          ← httpx client to :8001
│   │   │   └── urls.py
│   │   │
│   │   ├── recommendations/         ← Django proxy to FastAPI
│   │   │   ├── models.py            ← Cached rules in DB
│   │   │   ├── views.py
│   │   │   ├── services.py
│   │   │   └── urls.py
│   │   │
│   │   ├── targets/                 ← Target CRUD
│   │   │   ├── models.py
│   │   │   ├── views.py
│   │   │   ├── serializers.py
│   │   │   └── urls.py
│   │   │
│   │   └── alerts/                  ← Module 5
│   │       ├── models.py            ← Alert model
│   │       ├── views.py             ← GET/PATCH/mark-read
│   │       ├── rules.py             ← Threshold logic
│   │       └── urls.py
│   │
│   ├── manage.py
│   └── requirements.txt
│
├── 📂 ml_service/                   ← FastAPI (port 8001)
│   ├── main.py                      ← FastAPI app entry point
│   ├── routers/
│   │   ├── forecast.py              ← /forecast routes
│   │   └── recommendations.py       ← /recommend routes
│   ├── core/
│   │   ├── prophet_model.py         ← Prophet train + predict
│   │   ├── fpgrowth_model.py        ← Basket builder + FP-Growth
│   │   └── model_store.py           ← joblib save/load .pkl
│   ├── database.py                  ← SQLAlchemy engine + session
│   ├── schemas.py                   ← Pydantic request/response models
│   ├── trained_models/              ← .pkl files (gitignored)
│   └── requirements.txt
│
├── 📂 frontend/                     ← React 18 (port 3000)
│   ├── src/
│   │   ├── api/
│   │   │   ├── authApi.js
│   │   │   ├── dashboardApi.js
│   │   │   ├── forecastApi.js
│   │   │   ├── recommendApi.js
│   │   │   ├── alertsApi.js
│   │   │   └── uploadApi.js
│   │   ├── components/
│   │   │   ├── common/              ← Button, Card, Badge, Spinner, Modal
│   │   │   ├── dashboard/
│   │   │   │   ├── KPICard.jsx
│   │   │   │   ├── SalesTrendChart.jsx
│   │   │   │   ├── TargetProgressBar.jsx
│   │   │   │   ├── StoreComparisonChart.jsx
│   │   │   │   └── TopProductsTable.jsx
│   │   │   ├── recommendations/
│   │   │   │   ├── RecommendationPanel.jsx
│   │   │   │   └── CrossSellCard.jsx
│   │   │   └── alerts/
│   │   │       ├── AlertBell.jsx
│   │   │       └── AlertList.jsx
│   │   ├── pages/
│   │   │   ├── LoginPage.jsx
│   │   │   ├── DashboardPage.jsx    ← All stores overview
│   │   │   ├── StorePage.jsx        ← Single store deep-dive
│   │   │   ├── ComparePage.jsx
│   │   │   └── AdminPage.jsx
│   │   ├── store/                   ← Zustand
│   │   │   ├── authStore.js
│   │   │   ├── dashboardStore.js
│   │   │   └── alertStore.js
│   │   ├── routes/
│   │   │   └── ProtectedRoute.jsx   ← Redirects if no token / wrong role
│   │   ├── App.jsx
│   │   └── main.jsx
│   └── package.json
│
├── 📂 sample_data/                  ← For dev & demo (electrical products)
│   ├── stores.csv
│   ├── products.csv                 ← Wires, MCBs, Switches, Fans, Bulbs...
│   └── sales_store1.csv             ← with transaction_id, 100+ rows
│
├── .env.example                     ← Env variable template
├── .gitignore
└── README.md
```

---

## 8. 📦 Requirements Files

### backend/requirements.txt
```
django==5.1
djangorestframework==3.15
djangorestframework-simplejwt==5.3
psycopg2-binary==2.9
django-cors-headers==4.4
python-decouple==3.8
httpx==0.27
Pillow==10.4
```

### ml_service/requirements.txt
```
fastapi==0.111
uvicorn==0.30
prophet==1.1
mlxtend==0.23
pandas==2.2
numpy==1.26
scikit-learn==1.5
sqlalchemy==2.0
psycopg2-binary==2.9
joblib==1.4
pydantic==2.7
python-decouple==3.8
```

### frontend/package.json (key dependencies)
```json
{
  "dependencies": {
    "react": "^18.0.0",
    "react-dom": "^18.0.0",
    "react-router-dom": "^6.0.0",
    "recharts": "^2.0.0",
    "zustand": "^4.0.0",
    "axios": "^1.0.0",
    "tailwindcss": "^3.0.0"
  }
}
```

---

## 9. 🌿 Git Branching Strategy

```mermaid
flowchart LR
    MAIN["🔒 main\n(production-ready)\nTeam Lead merges here"]
    DEV["🔄 dev\n(integration)\nAll PRs merge here"]
    M1["feature/module-1\nBackend Dev 1"]
    M2A["feature/module-2a\nML Engineer"]
    M2B["feature/module-2b\nML Engineer"]
    M3["feature/module-3\nFrontend Dev"]
    M4["feature/module-4\nFrontend Dev"]
    M5["feature/module-5\nBackend Dev 2"]
    M6["feature/module-6\nBackend Dev 2"]

    DEV --> MAIN
    M1 & M2A & M2B & M3 & M4 & M5 & M6 --> DEV
```

### Git Rules
| Rule | Why |
|---|---|
| ❌ Never push directly to `main` or `dev` | Prevents breaking shared code |
| ✅ Always create a Pull Request to merge into `dev` | Code review before integration |
| ✅ 1 teammate approves PR before merge | Catch bugs early |
| ✅ PR title: `[Module X] Short description` | Easy to track |
| ✅ Commit: `feat:` / `fix:` / `chore:` prefix | Clean commit history |
| ✅ Delete feature branch after merge | Keeps repo clean |
| ✅ Always `git pull origin dev` before starting new work | Avoid merge conflicts |

---

## 10. 🗓 6-Phase Development Timeline

```mermaid
flowchart LR
    P1["📐 Phase 1\nWeeks 1–2\nFoundation\n─────────\n✅ GitHub repo + branches\n✅ DB schema + migrations\n✅ Sample CSV data\n✅ Module 6: Auth API\n✅ Django + React scaffold"]

    P2["🔌 Phase 2\nWeek 3\nData Pipeline\n─────────\n✅ Module 1: CSV upload\n✅ Validation logic\n✅ Store + Product admin\n✅ Verify multi-store data"]

    P3["📊 Phase 3\nWeek 4–5\nDashboard\n─────────\n✅ KPI API endpoints\n✅ React dashboard\n✅ Charts connected\n✅ Store comparison\n✅ Date/store filters"]

    P4["🤖 Phase 4\nWeek 5–6\nML Engine\n─────────\n✅ FastAPI service\n✅ Prophet forecasting\n✅ FP-Growth reco\n✅ Save results to DB\n✅ APIs live"]

    P5["🔗 Phase 5\nWeek 7\nIntegration\n─────────\n✅ Forecast UI connected\n✅ Reco UI connected\n✅ Module 5: Alerts\n✅ Role permissions tested\n✅ Bad CSV tests"]

    P6["🧪 Phase 6\nWeek 8\nFinalization\n─────────\n✅ End-to-end testing\n✅ Bug fixes\n✅ README + docs\n✅ Demo dataset ready\n✅ Demo presentation"]

    P1 --> P2 --> P3 --> P4 --> P5 --> P6
```

### Critical Path (Order Must Be Followed)
```
Day 1–3  →  DB schema agreed + migrated     ← EVERYONE UNBLOCKED AFTER THIS
Day 1–3  →  Auth module working (Module 6)  ← ALL API CALLS NEED JWT
Day 2–5  →  Sample CSV data created         ← ML + FRONTEND NEED DATA
After    →  All other modules in parallel
```

---

## 11. 👥 Team of 4 — Who Owns What

| Person | Owns | Branch(es) |
|---|---|---|
| **Team Lead** | Repo setup · DB schema · Migration files · PR reviews · Integration testing | `dev` |
| **Backend Dev 1** | Module 1 (CSV upload + validation) · Dashboard KPI endpoints | `feature/module-1` |
| **Backend Dev 2** | Module 6 (Auth + JWT) first → Module 5 (Alerts) → Targets CRUD | `feature/module-6`, `feature/module-5` |
| **ML Engineer** | FastAPI service setup → Module 2A (Prophet) → Module 2B (FP-Growth) | `feature/module-2a`, `feature/module-2b` |

> [!TIP]
> You are 4 members. Frontend Dev role is not assigned separately — either Team Lead or Backend Dev 1 also handles React, OR you get a 5th member. For 4 members, **Team Lead handles Module 3+4 (React)** after completing setup, or Backend Dev 1 extends to Frontend too. Decide this on Day 1.

---

## 12. ⚠️ 8 Critical Implementation Rules

> [!CAUTION]
> These are mistakes that will break the project. Every team member reads this.

1. **`transaction_id` is mandatory in SALES.** Without it, FP-Growth cannot build baskets and Module 2B fails entirely. It must be in every CSV row.

2. **Use `DecimalField` for all money.** Django's `FloatField` has floating-point rounding errors. Use `DecimalField(max_digits=12, decimal_places=2)`.

3. **Never change DB schema without telling the team.** Run `makemigrations`, commit the migration file, everyone runs `migrate`.

4. **Enforce permissions in Django API views.** A StoreManager must be blocked by the Django view — hiding a React page is NOT security.

5. **Average Transaction Value = `SUM(amount) / COUNT(DISTINCT transaction_id)`.** NOT total rows. Each row = one product line, not one transaction.

6. **Do NOT add "Out of Stock" alert.** No inventory data exists. Zero sales ≠ out of stock. This alert type is removed from v1.

7. **Prophet needs sufficient history.** Minimum 2–4 weeks of daily sales data. Use realistic seed data, not 3 days of records.

8. **API contracts are locked.** If a module owner needs to change a response field, announce it in the team group so other modules don't break.

---

## 13. 🚀 Day 1 Setup Commands

### Team Lead runs these once

```bash
# Step 1: Create GitHub repo (do on GitHub.com first)
# Name: retail-dashboard | Private | Add README

# Step 2: Clone and set up branches
git clone https://github.com/YOUR_ORG/retail-dashboard.git
cd retail-dashboard
git checkout -b dev
git push origin dev

# Step 3: Create all feature branches
git checkout -b feature/module-1 dev && git push origin feature/module-1
git checkout -b feature/module-2a dev && git push origin feature/module-2a
git checkout -b feature/module-2b dev && git push origin feature/module-2b
git checkout -b feature/module-3 dev && git push origin feature/module-3
git checkout -b feature/module-4 dev && git push origin feature/module-4
git checkout -b feature/module-5 dev && git push origin feature/module-5
git checkout -b feature/module-6 dev && git push origin feature/module-6
git checkout dev

# Step 4: Create folder structure
mkdir -p backend/config/settings
mkdir -p backend/apps/authentication backend/apps/stores
mkdir -p backend/apps/data_ingestion backend/apps/dashboard
mkdir -p backend/apps/forecasting backend/apps/recommendations
mkdir -p backend/apps/targets backend/apps/alerts
mkdir -p ml_service/routers ml_service/core ml_service/trained_models
mkdir -p frontend/src/api frontend/src/components/common
mkdir -p frontend/src/components/dashboard frontend/src/components/recommendations
mkdir -p frontend/src/components/alerts frontend/src/pages
mkdir -p frontend/src/store frontend/src/routes
mkdir -p sample_data

# Step 5: Django backend
cd backend
python -m venv venv
venv\Scripts\activate          # Windows
pip install django djangorestframework djangorestframework-simplejwt psycopg2-binary django-cors-headers python-decouple httpx Pillow
django-admin startproject config .
python manage.py startapp authentication apps/authentication
python manage.py startapp stores apps/stores
python manage.py startapp data_ingestion apps/data_ingestion
python manage.py startapp dashboard apps/dashboard
python manage.py startapp forecasting apps/forecasting
python manage.py startapp recommendations apps/recommendations
python manage.py startapp targets apps/targets
python manage.py startapp alerts apps/alerts
cd ..

# Step 6: FastAPI ML service
cd ml_service
python -m venv venv
venv\Scripts\activate
pip install fastapi uvicorn prophet mlxtend pandas numpy scikit-learn sqlalchemy psycopg2-binary joblib pydantic python-decouple
cd ..

# Step 7: React frontend
cd frontend
npm create vite@latest . -- --template react
npm install
npm install tailwindcss @tailwindcss/vite recharts zustand axios react-router-dom
cd ..

# Step 8: Commit scaffold
git add .
git commit -m "chore: initial project scaffold"
git push origin dev
```

### .env.example (create in root)
```env
# Django
SECRET_KEY=your-secret-key-here
DEBUG=True
ALLOWED_HOSTS=localhost,127.0.0.1

# PostgreSQL
DB_NAME=retail_dashboard
DB_USER=postgres
DB_PASSWORD=yourpassword
DB_HOST=localhost
DB_PORT=5432

# JWT
JWT_ACCESS_TOKEN_LIFETIME_MINUTES=15
JWT_REFRESH_TOKEN_LIFETIME_DAYS=7

# ML Service
ML_SERVICE_URL=http://localhost:8001
```

---

## 14. ✅ Pre-Start Checklist

### Team Lead (Day 1)
- [ ] Create GitHub repo `retail-dashboard`
- [ ] Set branch protection on `main` and `dev` (require PR + 1 approval)
- [ ] Create all 7 feature branches from `dev`
- [ ] Create `.env.example`
- [ ] Share this document with all team members
- [ ] Set up task board (GitHub Projects / Trello / Notion)
- [ ] Agree on who handles Frontend (Module 3+4) since team is 4 members

### Every Team Member (Before Writing Any Code)
- [ ] Read this full document once — all 14 sections
- [ ] Clone the repo and checkout your feature branch
- [ ] Set up local PostgreSQL and check connection
- [ ] Run `python manage.py migrate` on clean DB
- [ ] Run Django dev server: confirm it starts
- [ ] Do not edit files outside your module's folder

---

## 15. 🔮 v2 Upgrade Path (Future Reference)

When you are ready to scale up after v1 is complete:

```mermaid
flowchart TD
    V1["✅ v1 Complete\n(What you build now)"]
    
    R["Add Redis\npip install redis django-redis\nCache KPI aggregations\nBackground task queuing"]
    
    C["Add Celery + Celery Beat\npip install celery\nScheduled alert checks\nAuto-retrain Prophet weekly"]
    
    E["Add Email (Anymail)\nAlert notifications\nWeekly store summary digest"]
    
    D["Add Docker Compose\ndocker-compose.yml\nOne-command setup for team"]
    
    L["Add Live POS Integration\nWebhooks from POS system\nReal-time sales ingestion"]
    
    V1 --> R --> C --> E
    V1 --> D
    V1 --> L
```

> No code rewriting needed. All these slots into existing architecture.

---

*Document Version: 4.0 — Final Locked*
*Team Size: 4 members*
*Domain: Electrical Products*
*Stack: Django 5 + FastAPI + React 18 + PostgreSQL + Prophet + FP-Growth*
*Date: 2026-11-27*
*Redis · Celery · Email/SMS → v2*
