# Improvements

What changed relative to commit `85e3577`. Evidence for each item is in `TEST_REPORT.md`; the problems themselves are listed in `APPLICATION_AUDIT.md`.

## Bugs fixed
- **Frontend could not reach the API** (`//products` vs `/api/products`). The client now uses `VITE_API_URL` and the correct `/api/*` paths; the Vite dev proxy no longer strips `/api`.
- **Health check always said "healthy".** It now runs `SELECT 1` correctly and returns `503` when the database is down, without leaking error text.
- **500 on large numbers** (`quantity=10**30`) → bounded fields, clean `422`.
- **Whitespace-only names** are rejected; names and categories are trimmed.
- **Deployment config contradictions** (Procfile/gunicorn/uvicorn/Python versions/README) replaced by one consistent setup.
- Timestamps are now serialised as UTC with `Z` (browsers previously parsed them as local time).

## Architecture
- Single `main.py` split into `app/` (config, database, models, schemas, security, routers, app factory); `main:app` still works.
- Central settings (`pydantic-settings`), fail-fast on unsafe production config.
- Plain `def` handlers (threadpool) instead of `async def` around a blocking driver.
- Alembic migrations replace `create_all` at import time; `0002` handled and tested against a legacy PostgreSQL schema.
- Money is `NUMERIC(12,2)` (was float); DB `CHECK` constraints; `NOT NULL`s; indexes on name/category; `updated_at`.
- Structured logging with request IDs; centralized exception handlers (validation, integrity → 409, DB down → 503, unknown → generic 500).

## Features
- Backend: search, category filter, pagination with `X-Total-Count`, partial updates.
- Frontend: edit products, search (debounced), category filter, pagination, confirm-before-delete dialog, toast notifications, loading skeletons, retry on load failure, client-side validation, double-submit protection, request timeout/abort, light/dark/system theme, responsive layout, accessible labels/dialogs. Stats now come from the server (correct beyond one page).

## Security
- Optional `X-API-Key` for all write endpoints (constant-time compare); CORS allowlist (no wildcard, no credentials); per-IP rate limit; security headers; API docs hidden in production; request body schemas reject unknown fields; LIKE wildcards escaped in search; parameterised queries throughout.
- Removed the committed `test.py` containing a live DB password and untracked 2,629 committed `node_modules` files; added `.gitignore` files. **The leaked password still exists in git history and must be rotated.**
- Dependencies upgraded to current majors; `pip-audit` and `npm audit` report no known vulnerabilities.

## Delivery
- Dockerfiles (non-root, health checks), `docker-compose.yml`, `render.yaml` blueprint, GitHub Actions CI (lint, tests, audit, Postgres migration check, Docker builds), rewritten README.

## Not done / out of scope
- No per-user authentication or roles (API key only).
- No Redis-backed rate limiting, background jobs, caching or metrics endpoint; none is needed at this scale.
- No load-testing or traffic-generation feature exists in the app, so none was added.
- Docker images and the Render blueprint were written but not built/deployed in my environment (no Docker daemon / no Render access).
- Full premium visual redesign (glassmorphism, animated charts) was not attempted; the UI got a clean, accessible refresh instead.
