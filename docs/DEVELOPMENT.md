# Margito — Development Guide

All commands are PowerShell and run from the `backend/` or `frontend/`
directory (never the repo root) unless stated.

## 1. Prerequisites

- **Python 3.11+** (venv already exists at `backend/.venv`)
- **Node.js 18+** and npm
- A **Neon** Postgres database (dev) + the `margito_test` database
- An optional **Groq API key** (free tier). All features work without it via
  rule-based fallbacks — only the "AI-generated explanations/reports" get less
  polished.
- Resume upload parsing uses **PyMuPDF** + **python-docx** (bundled in
  `requirements.txt`, no system packages needed).
- The hands-free voice interview uses **edge-tts** for speech synthesis (bundled in
  `requirements.txt`, free, no API key) and Groq Whisper (`GROQ_STT_MODEL`) for
  speech-to-text — the WebSocket endpoint is at `ws://localhost:8000` and is
  **not** proxied through the Next.js app.

## 2. Environment variables

Copy names from `.env.example` at the repo root. The backend reads its env from
`backend/.env` (create it):

```
DATABASE_URL=postgresql://<user>:<password>@<host>/neondb?sslmode=require
SECRET_KEY=<long-random-string>
GROQ_API_KEY=gsk_...          # optional — LLM features (interview, resume scoring)
JSEARCH_API_KEY=...           # optional — primary job API (RapidAPI, free 500/mo)
JOOBLE_API_KEY=...            # optional — fallback job API (free)
ADZUNA_APP_ID=...             # optional — fallback job API (free 250/mo)
ADZUNA_API_KEY=...            # optional — fallback job API (free 250/mo)
```
Without job API keys the app still runs — `search_jobs` returns empty results.
Remotive and Arbeitnow are free and need no keys (always available).

Frontend vars (prefix `NEXT_PUBLIC_`) are optional for dev since the API proxy
is same-origin; see §5.

## 3. Backend — setup & run

```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt   # once / after deps change
.\.venv\Scripts\python.exe -m scripts.seed_db                    # tables + extension + column migrations (seeds NO jobs)
.\.venv\Scripts\python.exe -m scripts.create_indexes             # HNSW index (once)
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

- Start from `backend/` so the `app` package imports.
- Verify: `http://localhost:8000/health` → `{"status": "ok"}`.
- Interactive docs: `http://localhost:8000/docs`.
- No model download on first run: `embedding_service.py` uses scikit-learn's
  `HashingVectorizer`, so there is no cold start and nothing to cache.

## 4. Backend — tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest tests -q
```

- Uses the `margito_test` database (auto-derived from `DATABASE_URL`).
- 25 tests cover: health, CORS, auth (register/login/me, wrong creds, weak
  password, duplicate email), profile upsert (+ rich-fields round trip),
  recommendations, roadmap progress, resume analysis (text) + resume upload
  (TXT/DOCX/unsupported/scanned-PDF + structured extraction), job matching,
  interview Q&A + report, and authorization (401 without token, no cross-user
  access).

## 5. Frontend — setup & run

```powershell
cd frontend
npm install
npm run dev        # http://localhost:3000
```

- Calls to the backend go through the Next.js proxy
  (`app/api/[...path]/route.ts`), same-origin — no CORS in dev.
- `npm run build` MUST pass before any commit. `npm run lint` (eslint) MUST pass.
- `.env.local` (optional): `NEXT_PUBLIC_API_URL` is not needed because of the
  proxy; leave unset in dev.

## 6. Frontend auth flow (how it's wired)

- `POST /api/auth/login` and `/api/auth/register` proxy to the backend, then set
   the `margito_token` **httpOnly** cookie (SameSite=Lax) via the Next.js
  route handler.
- `middleware.ts` redirects unauthenticated visitors away from protected routes.
- `lib/api-client.ts` attaches the cookie automatically (same-origin fetch) and
  reads the session via `GET /auth/me`.
- Login/signup pages are the remaining frontend work (see `master_spec.md`
  § CURRENT STATUS).

## 7. Repo hygiene (agents: read this)

- `.env`, `*.env`, `uvicorn*.log` are gitignored — never commit them.
- New env var → add the **name only** to `.env.example` (repo root).
- After a major change, update `master_spec.md` + `PROGRESS.md` + the relevant
  `docs/` file (see `AGENTS.md` § 5 — it's mandatory).
- Python: 4-space indent, module docstrings. TS/React: match existing component
  patterns; no new state library without a `DECISIONS.md` entry.

## 8. Troubleshooting

| Symptom | Fix |
|---|---|
| `numpy.dtype size changed / warning` | numpy 2 vs scikit-learn — keep the pinned versions in `requirements.txt`; rebuild venv if needed |
| SSL errors on Neon | use `?sslmode=require` in `DATABASE_URL` |
| Embeddings empty in DB | Jobs are now fetched live from JSearch API — no local seeding needed |
| `margito_test` not found | create it in Neon SQL editor: `CREATE DATABASE margito_test;` |
| Tests slow on first run | DB round-trips on Neon (free tier latency) |
| Frontend `npm run build` fails | run `npm run lint`; fix type errors; both must pass |
