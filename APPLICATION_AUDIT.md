# Application Audit

Audit of commit `85e3577` ("Revise live demo links in README"), done before any code was changed.
Items marked **[reproduced]** were confirmed by running the original code, not just by reading it.

## 1. What the application is

A small inventory CRUD app: a FastAPI + SQLAlchemy backend (`backend/main.py`, 216 lines, one file) and a React 18 + Vite frontend (`frontend/src/App.jsx`, 252 lines). It uses SQLite locally and Render PostgreSQL in production. It has no authentication, tests, migrations, CI, Dockerfile or load-testing feature. The "load-testing / traffic generation" rules in the brief therefore do not apply; none was added.

## 2. Critical findings

| # | Finding | Evidence |
|---|---------|----------|
| C1 | **Live database credential committed to a public repo.** `test.py` contains a full Render PostgreSQL URL with username and password. It stays in git history even after the file is deleted. | `test.py:4` |
| C2 | **The frontend cannot talk to the backend.** `API_URL` ends in `/` and the code calls `${API_URL}/products`. That gives `//products`, and the backend route is `/api/products` anyway. **[reproduced]** `GET /products` returns 404. | `App.jsx:5,22` |
| C3 | **Health check is wrong.** `db.execute("SELECT 1")` raises under SQLAlchemy 2.x because raw strings must be wrapped in `text()`. The exception is swallowed, and the endpoint still returns `"status": "healthy"`, so Render's health check passes even when the DB is down. **[reproduced]** | `main.py:152` |
| C4 | **Deployment config is contradictory.** `Procfile` runs `gunicorn app:app` (no `app.py` exists, and gunicorn is not in `requirements.txt`). `render.yaml` runs `uvicorn main:app --port 10000`. `runtime.txt` says Python 3.10.0 (twice, in two places) while `render.yaml` says 3.11.9. The README describes a Flask app that does not exist. | `backend/Procfile`, `render.yaml`, `runtime.txt` |
| C5 | **2,629 `node_modules` files are committed** (about 63 MB). There is no root `.gitignore`. | `git ls-files` |

## 3. High-severity findings

- **H1. No authentication or authorization.** Anyone who finds the URL can create, edit or delete all data.
- **H2. CORS is `allow_origins=["*"]` together with `allow_credentials=True`.** This is the most permissive setting, and browsers reject that combination anyway.
- **H3. Unhandled 500 on out-of-range integers.** `quantity=10**30` raises `OverflowError` inside the DB driver and returns an unstructured 500. **[reproduced]** There is no upper bound on `quantity` or `price`.
- **H4. Whitespace-only names are accepted** (`"   "` returns 201). **[reproduced]** No trimming or normalisation.
- **H5. Unbounded list endpoint.** `GET /api/products` returns every row with no pagination, search or filter. The `limit` parameter is silently ignored. **[reproduced]**
- **H6. Blocking I/O inside `async def` handlers.** The handlers use the synchronous SQLAlchemy session, so each request blocks the event loop. Plain `def` handlers would run in the threadpool.
- **H7. Raw DB error text is returned to clients** from the health endpoint, which leaks internals.
- **H8. Brittle DB URL handling.** The password re-encoding uses `str.replace` on the whole URL, so a password that also appears in the username or host corrupts it. It is wrapped in a bare `except: pass`.

## 4. Medium / low findings

- Money is stored as `Float`. Totals can drift, and values like `0.1 + 0.2` appear in sums.
- Schema is created by `Base.metadata.create_all` at import time. There are no migrations, so schema changes cannot be rolled out safely.
- Pydantic v1 idioms (`class Config: orm_mode`, `.dict()`) on Pydantic v2, which causes deprecation warnings. `sqlalchemy.ext.declarative.declarative_base` is also deprecated. `datetime.utcnow()` is deprecated.
- `print()` is used instead of logging, with no request IDs and no structured output. No centralized exception handlers.
- Dependencies are exact-pinned to late-2023 versions (`fastapi==0.104.1`, `pydantic==2.5.0`). There is no lockfile for Python and no dependency auditing.
- `/api/stats` exists in the backend, but the frontend recomputes totals client-side from the full list, and shows wrong "Total Products" once pagination exists.
- Frontend: no edit or update UI even though `PUT` exists. No search. No loading state on submit, so a double click creates duplicates. There is no request timeout or abort on unmount. Numeric inputs coerce an empty field to `0` silently. The "Refresh" and delete flows have no feedback. Whole-page "Loading…" replaces the UI on first load. Native `window.confirm`.
- Frontend `vite.config.js` proxy rewrites `/api` to `/`, which strips the prefix the backend requires, so the dev proxy is also broken. `package.json` scripts use `npx vite`.
- `README.md` lists wrong files, wrong commands (`python app.py`), a placeholder clone URL and a `Flask` stack. The "Live Demo" link text and target differ.
- `test.py` is not a test. It queries a table called `product`, but the model creates `products`.
- `backend/.env.example` is read by nothing, since `python-dotenv` is not called. Config is scattered across `os.getenv`.
- No CI, no Dockerfile, no container health check, no security headers, no rate limiting.

## 5. Architecture assessment

Single-file backend that mixes configuration, ORM models, schemas, routes and startup side effects. It is small enough to understand, but there is no seam for tests (import has side effects: opens a DB, creates tables). Plan: split into a package, keep the public `main:app` entry point so existing start commands keep working, and keep all existing endpoints and response shapes (`/api/products`, `/api/stats`, `/api/health`, `/`).

## 6. Out of scope / not applicable

- Load testing and traffic generation: the app has none. Not added.
- AI agents: the app has none.
- A full premium redesign (glassmorphism, animated charts, etc.): this is a one-screen CRUD tool. The UI gets a clean, responsive refresh with a light/dark theme and proper states, not decoration.

## 7. Required follow-up by the owner (cannot be done from code)

1. **Rotate the Render PostgreSQL password now** (Render dashboard, then update `DATABASE_URL`). Treat the old one as public.
2. Consider purging it from git history (`git filter-repo`) and force-pushing. Rotation is what actually protects you.
