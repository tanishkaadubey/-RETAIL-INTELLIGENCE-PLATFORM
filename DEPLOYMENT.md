# Deployment Guide — Retail Intelligence Platform

## 1. Prerequisites

- **Python**: 3.12+
- **Node.js**: 20+ (with npm)
- **PostgreSQL**: 15+
- **Reverse Proxy (Production)**: Nginx or Caddy (for TLS termination and serving static/frontend assets)
- **WSGI Server (Production)**: Gunicorn (Linux) or Waitress (Windows)

---

## 2. Environment Configuration

Copy `.env.example` to `.env` in the project root (or configure environment variables in your host/container):

```bash
cp .env.example .env
```

Required production variables:

| Variable | Description | Example |
|---|---|---|
| `DJANGO_SETTINGS_MODULE` | Settings module | `config.settings.production` |
| `SECRET_KEY` | Strong random Django secret key | `openssl rand -hex 32` |
| `DEBUG` | Must be `False` in production | `False` |
| `ALLOWED_HOSTS` | Comma-separated hostnames | `analytics.example.com` |
| `CORS_ALLOWED_ORIGINS` | Allowed frontend origins | `https://analytics.example.com` |
| `DB_NAME` / `DB_USER` / `DB_PASSWORD` / `DB_HOST` / `DB_PORT` | PostgreSQL connection | `retail_dashboard` |
| `DB_CONN_MAX_AGE` | Persistent DB connection seconds | `60` |
| `SECURE_SSL_REDIRECT` | Redirect HTTP to HTTPS (behind TLS) | `True` |
| `ML_SERVICE_URL` | FastAPI ML service base URL | `http://127.0.0.1:8001` |

Frontend environment (`frontend/.env.production`):
- `VITE_API_BASE_URL=https://api.analytics.example.com` (defaults to `http://127.0.0.1:8000` in dev)

---

## 3. Backend Setup & Database Migrations

```bash
cd backend
python -m venv venv
# Linux/macOS: source venv/bin/activate
# Windows PowerShell: .\venv\Scripts\Activate.ps1

pip install -r requirements.txt
python manage.py migrate
python manage.py collectstatic --noinput
python manage.py check --deploy
```

Create an initial Admin user if needed:
```bash
python manage.py createsuperuser
```

Run production WSGI server (Linux example):
```bash
DJANGO_SETTINGS_MODULE=config.settings.production gunicorn config.wsgi:application \
  --bind 0.0.0.0:8000 --workers 4 --timeout 120
```

---

## 4. ML Service Setup

```bash
cd ml_service
python -m venv venv
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8001
```

Health check: `GET http://127.0.0.1:8001/health`

---

## 5. Frontend Build & Static Hosting

```bash
cd frontend
npm ci
npm run lint
npm run build
```

This produces optimized static assets in `frontend/dist/`. Serve `frontend/dist/` via Nginx with SPA fallback (`try_files $uri $uri/ /index.html;`) and proxy `/api/` and `/media/` to the Django backend.

---

## 6. Health Checks & Verification

- **Backend & PostgreSQL**: `GET /api/health/` → returns HTTP `200` with `{"status": "ok", "database": "ok"}` (or `503` if DB is unreachable).
- **ML Service**: `GET /health` on port `8001`.

---

## 7. Troubleshooting

- **CORS errors**: Verify `CORS_ALLOWED_ORIGINS` includes the exact frontend scheme + domain + port.
- **401 Unauthorized after idle**: JWT access tokens expire in 15 minutes; the frontend automatically refreshes using the refresh token.
- **Database connection refused**: Confirm PostgreSQL is running and `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` match.
- **Static/Media 404s**: Ensure `collectstatic` was run and Nginx serves `STATIC_ROOT` (`/static/`) and `MEDIA_ROOT` (`/media/`).
