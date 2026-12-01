# Test Report

Run on 2026-12-01 in a Linux sandbox (Python 3.13, Node 22, PostgreSQL 16, Chrome). Every number below comes from an actual run of the commands shown.

| Check | Command | Result |
|---|---|---|
| Backend lint | `ruff check .` | clean |
| Backend tests | `pytest` | **45 passed** |
| Python dependency audit | `pip-audit -r requirements.txt` | no known vulnerabilities |
| Frontend lint | `eslint src` | clean |
| Frontend tests | `vitest run` | **30 passed** (3 files) |
| Frontend build | `vite build` | OK, JS 152 KB (50 KB gzip) |
| npm audit (incl. dev) | `npm audit` | 0 vulnerabilities |
| Real-browser E2E | `node e2e/smoke.mjs` (Chrome → Vite → gunicorn → PostgreSQL) | **passed**: create → search → edit → delete → theme; zero console errors / 5xx |
| Migrations on PostgreSQL 16 | `alembic upgrade/downgrade/upgrade` | passed; model/DB drift check empty (fresh and legacy) |

## What the tests cover
- **API (pytest):** CRUD lifecycle, defaults, trimming, 12 invalid-input cases, partial update, null/unknown-field rejection, `updated_at`, bad IDs, pagination/search/filter/`X-Total-Count`, limit cap, ordering, exact money totals, SQL-injection strings stored inertly, LIKE wildcard escaping.
- **Security/ops:** API-key required on all writes (reads public), CORS allow/deny, wildcard CORS rejected in production, docs disabled in production, rate limit 429 + `Retry-After` (health exempt), security headers, request-ID round trip, health `503` with no secret leakage, DB failure → clean 503, unhandled error → generic 500.
- **Config/migrations:** URL normalisation (incl. percent-encoded passwords), env parsing, fresh migration + downgrade/upgrade, **upgrade of a simulated v1 production database with dirty rows**, ORM-vs-migration drift.
- **Frontend (vitest):** validation rules, API client (URL building, key only on writes, error mapping, network failure, abort), and the App against a fake server: load, load-failure + retry, validation blocks submission, add, failed add keeps input, edit, delete confirm/cancel, debounced search, API-key handling, correct `/api/` paths.

## Verified by hand against the running stack (gunicorn, production mode, PostgreSQL)
Write without key → 401; with key → 201; oversized quantity → 422; `/docs` → 404; CORS allowed only for the configured origin; JSON request logs with request IDs.

Legacy PostgreSQL data after migration: NULL category → `General`, NULL/negative quantity & price → 0, `9.995` → `10.00`, `0.1+0.2` → `0.30`. Note the float→numeric conversion rounds to cents.

## Measurement
Original vs. new `GET /api/products`, 5,000 rows, SQLite, in-process `TestClient`, 60 requests (not a load test):

| | rows returned | response size | median | p95 |
|---|---|---|---|---|
| original | 5,000 | 551 KB | 43.6 ms | 89.5 ms |
| new (default page) | 50 | 7.7 KB | 9.4 ms | 12.1 ms |

This is a behaviour change (the list is paginated), not a like-for-like speed-up; it bounds response size and time as the table grows. No other performance claims are made.

## Not verified
- Docker images and `docker-compose` were not built (no Docker daemon available); the container start command and health-check command were run directly and worked, and the YAML files parse.
- `render.yaml` and the GitHub Actions workflow were not executed on their platforms.
- No concurrent/load testing was performed.
