# Inventory Management

Full-stack inventory app: **FastAPI + SQLAlchemy + Alembic** backend, **React 18 + Vite** frontend, SQLite for local dev and PostgreSQL in production.

- Create, edit, delete, search, filter and paginate products; live inventory stats
- Validated input end to end, structured errors with request IDs, JSON logs
- Optional API-key protection for write endpoints, CORS allowlist, per-IP rate limiting, security headers
- Versioned DB migrations, Docker images, Render blueprint, CI pipeline

## Project layout

```
backend/
  app/            config, database, models, schemas, security, routers/, main (app factory)
  alembic/        migrations (0001 baseline, 0002 numeric money + constraints)
  tests/          pytest suite
  main.py         compatibility entry point: `uvicorn main:app`
frontend/
  src/            App, components/, api client, validation (+ vitest tests)
  e2e/smoke.mjs   real-browser smoke test (Playwright core + Chrome)
docker-compose.yml   local stack (Postgres + API + UI)
render.yaml          Render blueprint (DB + API + static site)
.github/workflows/ci.yml
```

## Run locally

**Backend** (Python 3.11+)
```bash
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env
alembic upgrade head                                   # creates the SQLite schema
uvicorn main:app --reload                              # http://localhost:8000/docs
```

**Frontend** (Node 18+)
```bash
cd frontend
npm install
npm run dev                                            # http://localhost:5173 (proxies /api → :8000)
```

**Or everything with Docker:** `docker compose up --build` → UI http://localhost:8080, API http://localhost:8000.

## Configuration (backend, environment variables)

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `sqlite:///./inventory.db` | `postgres://` and `postgresql://` URLs both work |
| `ENVIRONMENT` | `development` | `production` disables `/docs`, `/redoc`, `/openapi.json` and rejects `CORS_ORIGINS=*` |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated allowed browser origins |
| `API_KEY` | *(unset)* | If set, `POST/PUT/DELETE` require header `X-API-Key`. **Set this in production.** |
| `RATE_LIMIT_PER_MINUTE` | `120` | Per client IP, per process. `0` disables |
| `LOG_LEVEL` / `LOG_JSON` | `INFO` / `false` | Set `LOG_JSON=true` for structured logs |

Frontend: `VITE_API_URL` (build time) is the API base URL; leave empty in dev.

## API

| Method | Path | Notes |
|---|---|---|
| GET | `/api/products` | `q` (name search), `category`, `skip`, `limit` (default 50, max 200). Total in `X-Total-Count` header |
| POST | `/api/products` | `name` (1–100), `category`, `quantity` (0–1e9), `price` (0–9,999,999,999.99, 2 dp) |
| GET / PUT / DELETE | `/api/products/{id}` | PUT is a partial update; unknown fields and explicit `null` are rejected |
| GET | `/api/stats` | Server-computed totals |
| GET | `/api/health` | `200` healthy, `503` if the DB is unreachable (no internal details leaked) |

Errors are JSON: `{"detail": "...", "request_id": "..."}`; validation errors also include `errors: [{field, message}]`.

## Tests and checks

```bash
cd backend  && ruff check . && pytest && pip-audit -r requirements.txt
cd frontend && npm run lint && npm test && npm run build && npm audit --omit=dev
# real browser (needs the stack running and Chrome):
cd frontend && CHROME_PATH=/usr/bin/google-chrome API_KEY=<key-if-set> node e2e/smoke.mjs
```

## Deploy on Render

1. Push this repo, then **New → Blueprint** and select it (`render.yaml` creates the database, API and static site).
2. Set the prompted variables: `API_KEY` (long random string), `CORS_ORIGINS` (the web service URL), and on the web service `VITE_API_URL` (the API service URL). Redeploy the web service after setting it.
3. Migrations run automatically on each API start. Health check: `/api/health`.

**Upgrading an existing v1 database:** migration `0002` repairs legacy rows (NULLs → defaults, negatives → 0), converts `price` to `NUMERIC(12,2)` (rounded to cents), and adds constraints. Back up the database first.

## Security notes and known limits

- The API key is a shared secret for the whole deployment, not per-user login. The frontend lets an operator paste it for the session (kept in `sessionStorage`, never in the bundle). For multi-user access, add real authentication (e.g. OAuth/JWT).
- The rate limiter is in memory and per process; with several instances use an edge/shared limiter.
- Never commit `.env`. A database password was committed in an earlier version of this repo (see `APPLICATION_AUDIT.md`): **rotate it.**
