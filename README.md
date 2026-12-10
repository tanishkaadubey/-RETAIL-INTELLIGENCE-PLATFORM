# Retail Intelligence Platform

A full-stack retail analytics, forecasting, anomaly detection, executive reporting, and business alerting platform powered by Django REST Framework, PostgreSQL, FastAPI (Prophet + FP-Growth), and React 19 + Recharts.

## Key Features

- **Role-Based Access Control (RBAC)**:
  - **Admin**: Full access across all stores (Indore, Bhopal, Jabalpur), CSV data ingestion, and user management.
  - **Store Manager**: Scoped strictly to their assigned store across all dashboards, analytics, reports, and alerts.
- **Dashboard Overview (`/dashboard`)**: Real-time KPIs, revenue trends, top products, and store comparisons.
- **Sales Comparison (`/comparison`)**: Multi-store grouped bar charts, multi-line trends, category breakdowns, contribution donuts, and sortable rankings.
- **Advanced Analytics & Drill-Down (`/analytics`)**: Store → Category → Product interactive drill-down with breadcrumbs, time granularity (daily/weekly/monthly/quarterly/yearly), and automated data insights.
- **Anomaly Detection (`/anomalies`)**: Z-score and statistical pattern detection with investigation workflow and audit logs.
- **Executive Reports & Custom Report Builder (`/reports`)**: Filtered executive KPIs, monthly MoM performance, product/category rankings, and Excel/CSV/PDF/Print exports.
- **Business Alerts Center (`/alerts`)**: Automated alerts from anomalies, low-performing products, and forecast demand shifts with deduplication, read/unread tracking, audit history, and Header notification bell.
- **Demand Forecasting (`/forecast`) & Recommendations (`/recommendations`)**: Prophet time-series forecasts and FP-Growth market-basket recommendations via the ML service.

## Architecture

- `backend/` — Django 5 + DRF + SimpleJWT + PostgreSQL
- `frontend/` — React 19 + Vite 8 + Tailwind CSS v4 + Recharts 3 + Zustand 5
- `ml_service/` — FastAPI + Prophet + mlxtend (FP-Growth)

## Quick Start (Development)

1. **Backend**:
   ```bash
   cd backend
   .\venv\Scripts\Activate.ps1
   python manage.py migrate
   python manage.py runserver 8000
   ```
2. **ML Service**:
   ```bash
   cd ml_service
   uvicorn main:app --reload --port 8001
   ```
3. **Frontend**:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

See [DEPLOYMENT.md](DEPLOYMENT.md) for production setup, security hardening, and health checks.
