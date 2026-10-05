# AGENTS.md — Instructions for AI Agents Working in This Repo

This file is the **starting point for any AI coding agent** (Claude Code, Cursor,
Codium, Devin, GitHub Copilot, etc.) that will work on **Margito**.

> **If you are an AI agent that was handed ONLY `master_spec.md`**: read
> `master_spec.md` first — it is the single source of truth and points to the
> docs below. Then read this file for repo conventions and commands.

---

## 1. Project in one paragraph

Margito is a full-stack, AI-powered career guidance platform. A student or
job seeker builds a skill profile, gets career recommendations, a learning
roadmap, an ATS resume analysis, semantic job matches, and a mock AI interview —
all in one connected system.

- **Frontend:** Next.js (App Router) + TypeScript + Tailwind CSS v4 + framer-motion
- **Backend:** FastAPI (Python) + SQLAlchemy 2 (async) + asyncpg + pgvector
- **Database:** PostgreSQL 17 + **pgvector** (hosted on Neon free tier)
- **AI:** local embeddings (`HashingVectorizer`, 384-dim lexical) + Groq LLM (with
  rule-based fallbacks so every feature works even without an API key)

## 2. Repository layout

```
Career Guidance/
├── master_spec.md        <- SINGLE SOURCE OF TRUTH — read first, keep updated
├── AGENTS.md             <- this file
├── PROGRESS.md           <- running log of completed/in-progress tasks (keep updated)
├── DECISIONS.md          <- logged engineering decisions (keep updated)
├── README.md             <- quick-start for humans
├── .env.example          <- all env var names, no secrets
├── docs/
│   ├── ARCHITECTURE.md   <- system design, data flow, security model
│   ├── API.md            <- full REST API reference
│   ├── DATABASE.md       <- Postgres + pgvector schema & seeding
│   └── DEVELOPMENT.md    <- setup, run, test, build (all commands)
├── backend/              <- FastAPI service
│   ├── app/
│   │   ├── main.py       <- app entry, CORS, router registration
│   │   ├── config.py     <- pydantic-settings (env-driven)
│   │   ├── db.py         <- async SQLAlchemy engine/session + init_db
│   │   ├── db_models.py  <- ORM tables (users, profiles, jobs, etc.)
│   │   ├── deps.py       <- get_current_user (JWT) dependency
│   │   ├── models/       <- Pydantic request/response schemas
│   │   ├── routers/      <- auth, profile, recommendations, roadmap,
│   │   │                    resume, jobs, interview, health
│   │   ├── services/     <- business logic (see docs/ARCHITECTURE.md)
│   │   └── data/         <- curated JSON (skills 267, roles 56, resources 278) — NO job seed corpus
│   ├── scripts/          <- seed_db.py (schema only, no job rows), create_indexes.py
│   └── tests/            <- pytest suite (auth, profile, recs, roadmap, resume, jobs, interview)
└── frontend/             <- Next.js app
    ├── app/              <- routes (landing, about, login, signup, dashboard, onboarding, recommendations,
    │                        roadmap, resume, jobs, interview) + api/ (auth proxy + [...path] catch-all)
    ├── proxy.ts          <- Next 16 route guard for authenticated pages
    ├── components/       <- ui/, layout/, features/, onboarding/, motion/, auth/
    └── lib/              <- api-client.ts (same-origin proxy), auth.tsx (AuthProvider), types.ts, utils.ts, proxy.ts
```

## 3. Commands (run from the `backend/` or `frontend/` directory)

### Backend (Python 3.11+, venv at `backend/.venv`)
```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt   # install deps
.\.venv\Scripts\python.exe -m scripts.seed_db                    # create tables + profile-column migrations (NOTE: seeds NO jobs)
.\.venv\Scripts\python.exe -m scripts.create_indexes             # pgvector HNSW index
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
.\.venv\Scripts\python.exe -m pytest tests -q                   # run tests (uses margito_test DB)
```
- Backend must be started from `backend/` (so `app` package is importable).
- The `.env` file lives at `backend/.env`. See `.env.example` for all keys.

### Frontend (Node 18+, npm)
```powershell
cd frontend
npm install
npm run dev        # http://localhost:3000
npm run build      # production build — MUST pass before committing
npm run lint       # eslint — MUST pass
```
- **Both are CI gates on `main`.** `npm run lint` must report **0 errors**
  (warnings are tolerated); `npm run build` must be green.
- React 19 + Next 16 lint rules are strict and will fail CI:
  - no synchronous `setState` inside an effect body (`react-hooks/set-state-in-effect`)
  - never read `ref.current` during render (`react-hooks/refs`) — use state
    whenever the value gates rendered output
  - never call a hook conditionally (`react-hooks/rules-of-hooks`), including
    inside a JSX conditional
  - escape `"` in JSX text (`react/no-unescaped-entities`) — use `&ldquo;`/`&rdquo;`

## 4. Hard rules for agents

1. **Do not ask the user product/design questions** — the decisions are in
   `master_spec.md`. If genuinely ambiguous, make the conventional choice and
   log it in `DECISIONS.md`.
2. **Keep every feature working** — the backend has rule-based fallbacks for
   everything that depends on the Groq LLM. Never remove the fallback path.
3. **Never commit secrets.** `.env` files, `*.env`, `uvicorn*.log` must stay
   gitignored. If you add an env var, add the name (no value) to `.env.example`.
4. **No half-finished features.** End every task in a working, runnable state.
5. **Match existing style** — Python: 4-space indent, module docstrings where
   helpful; TypeScript/React: existing component patterns, no new state library
   without a decision in `DECISIONS.md`.

## 5. MANDATORY — keep docs in sync (read this twice)

Whenever you make a **major change**, you MUST update the corresponding doc in
the same commit/PR, or the whole team's agents will be working from stale
context:

| If you changed...                    | Update these files                                    |
|--------------------------------------|-------------------------------------------------------|
| API endpoint, request/response, auth | `docs/API.md` (+ `master_spec.md` if a core feature)  |
| Database table/column/index/seed     | `docs/DATABASE.md` (+ `master_spec.md` if schema-level)|
| Architecture, services, data flow    | `docs/ARCHITECTURE.md`                                 |
| Dependencies, run commands, setup    | `docs/DEVELOPMENT.md`, `requirements.txt`/`package.json`, `.env.example` |
| Anything at all                      | `PROGRESS.md` (log it) and, if it's a real decision, `DECISIONS.md` |
| Major feature / core change          | `master_spec.md` (status + stack + any spec text)      |

**The spirit of the rule:** a teammate should be able to hand their AI agent
`master_spec.md` alone and have the agent navigate the whole project correctly.
If your change makes `master_spec.md` inaccurate, you broke that contract — fix it.

## 6. Where to look first when asked to change a thing

| Task type                              | Start here                                            |
|----------------------------------------|-------------------------------------------------------|
| Add/change an API endpoint             | `backend/app/routers/<feature>.py` + `docs/API.md`    |
| Change business logic                  | `backend/app/services/<feature>.py`                   |
| Change the database                    | `backend/app/db_models.py` + `docs/DATABASE.md`       |
| Change auth / route protection         | `backend/app/routers/auth.py`, `app/deps.py`; frontend `app/api/`, `lib/` |
| Change a frontend page                 | `frontend/app/<route>/page.tsx` + `frontend/components/` |
| Change frontend API wiring             | `frontend/lib/api-client.ts`, `frontend/app/api/[...path]/route.ts` |
