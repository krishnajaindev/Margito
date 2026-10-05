# Margito — Architecture

## 1. System overview

```
Browser (Next.js 16, App Router)
   │  same-origin /api/* calls (proxy route attaches the httpOnly cookie)
   ▼
frontend/app/api/[...path]/route.ts  ──►  FastAPI (backend/app/main.py)  :8000
                                                  │  JWT Bearer auth (deps.get_current_user)
                                                  ▼
                                    PostgreSQL 17 + pgvector (Neon, ssl)
                                     users · profiles · job_postings(vector)
                                     roadmap_progress · interview_sessions
```

Two deployments, one repo:
- **Frontend** — Next.js; browser never talks to FastAPI directly. All calls go
  through a Next.js API proxy (`app/api/[...path]/route.ts`) that injects the
   JWT from the `margito_token` httpOnly cookie. Auth-specific routes
  (`/api/auth/login|register|logout`) set/clear that cookie.
- **Backend** — FastAPI, exposes a JSON REST API. Every endpoint except
  `/health`, `/auth/register`, `/auth/login` requires a valid Bearer token.

## 2. Backend layout & responsibilities

| Path                    | Responsibility |
|-------------------------|----------------|
| `app/main.py`           | App factory, CORS, lifespan (calls `init_db()`), router registration |
| `app/config.py`         | All settings from env (`.env`), pydantic-settings |
| `app/db.py`             | Async engine + `async_session_maker`, `get_db` dependency, `init_db` |
| `app/db_models.py`      | SQLAlchemy ORM: User, Profile, JobPosting (+HNSW idx), RoadmapProgress, InterviewSession |
| `app/deps.py`           | `get_current_user` — decodes JWT, loads user, 401 on failure |
| `app/models/`           | Pydantic v2 schemas (user, profile, recommendation, roadmap, resume, job, interview) |
| `app/routers/`          | One thin router per feature; validation + orchestration only |
| `app/services/`         | Business logic: skill_extraction, profile_text, embedding_service, recommendation_engine, roadmap_generator, resume_scorer, resume_parser, job_matcher, job_fetcher, job_api_manager (multi-API fallback), job_recommender pipeline (skill_graph, feature_engine, ranker, llm_reranker, recommender), llm_client, stt, tts, interview_service, auth_service |

### Service details

- **skill_extraction** — normalizes free-text skills against `data/skill_taxonomy.json`; returns canonical names + detected categories. No DB/LLM.
- **profile_text** — `build_profile_text()` renders the stored profile (skills, interests, career goal, plus the analysis-grade fields: education, experience, seniority, work preference, projects, certifications, languages, links) into the text embedded for job matching and used for interview context.
- **embedding_service** — lazy singleton around scikit-learn HashingVectorizer (384-dim, L2-normalized). Returns `None` when unavailable so callers degrade gracefully.
- **recommendation_engine** — hybrid fit scoring (skill coverage × semantic embedding similarity × interest boost); `enhance_recommendations()` rewrites explanations via Groq when a key is configured.
- **skill_graph** — in-memory skill knowledge graph (267 nodes, 258 typed edges). Related skill edges, prerequisite chains, 11 domain clusters, industry importance scores. Loaded once from `data/skill_taxonomy.json` + curated edge lists.
- **feature_engine** — extracts 31 numerical features per (profile, job) pair across 7 groups: skill (8), semantic (3), experience (4), preference (6), market (3), profile (4), structural (3). All features normalized to [0, 1].
- **ranker** — learning-to-rank scorer with adaptive group weights (adjusts based on profile completeness). Sub-feature weights per group. MMR diversity filtering (lambda=0.6) removes redundant results.
- **llm_reranker** — Groq-based re-ranking of top-20 candidates. Sends structured prompts, returns adjusted scores + strengths + gaps + learning paths + explanations. Falls back to rule-based enrichment when LLM unavailable.
- **recommender** — orchestrator tying all 5 pipeline stages into a single `recommend()` async call.
- **job_fetcher** — Smart job fetching pipeline. LLM generates targeted titles from profile, verification pipeline validates them, top 2-3 queries go to `job_api_manager`. Deduplication, caching.
- **job_api_manager** — Multi-API fallback orchestrator. Priority chain: JSearch (RapidAPI, 500/mo) → Jooble (key in URL) → Adzuna (250/mo) → SerpAPI Google Jobs (100/mo) → ScrapeDo Indeed proxy (1000/mo) → Remotive (free, no auth) → Arbeitnow (free, no auth). First-non-empty-wins cascade (not a merge). In-memory cache (24h TTL), per-API rate limit tracking, automatic failover on 429/exhaustion (5 consecutive errors → 5-min cooldown). Source salaries (USD) are converted to INR (₹, Indian digit grouping) at `USD_TO_INR = 83.0`.
- **roadmap_generator** — builds a 4-stage timeline (Foundations → Core Skills → Projects → Interview Prep) from `data/role_requirements.json` + `data/learning_resources.json`. Completion is tracked per skill/subtask (`skill:<name>` tokens) via `compute_progress` / `ordered_completed` (legacy whole-stage titles still accepted).
- **resume_scorer** — heuristic ATS scoring (5 sub-scores); when a parsed `structure` is
  supplied it scores the **whole document** (experience, education, skills, projects, summary
  + data-awareness in the fix list); `enhance_suggestions()` upgrades the fix list via Groq
  when available.
- **resume_parser** — file → text (PyMuPDF for PDF, `python-docx` for DOCX, plus TXT/Markdown;
  rejects scanned/image PDFs with no text layer) and text → structured data (taxonomy-backed
  skill detection, projects with links, education + mapped wizard fields, certifications,
  languages, links). Deterministic rules only — no API key required.
- **job_matcher** — pgvector cosine search (`embedding <=> query`), keyword-overlap fallback. **Currently dormant: the `job_postings` table holds no rows (no seed corpus exists in the repo), so this path returns `[]`; live job data comes from `job_api_manager` + the `recommender` pipeline instead.** See `docs/DOC_ACCURACY_AUDIT.md`.
- **llm_client** — Groq chat-completions wrapper; every call returns `None` on any failure. **Never raises.**
- **interview_service** — a **conversational AI agent**: each turn is generated (LLM) from the live transcript + the user's profile/resume context (`build_candidate_context`), producing dynamic follow-ups and an agent-decided ending (hard cap `SOFT_MAX_QUESTIONS = 25`); falls back to curated per-role banks + heuristic follow-ups. Transcript → in-depth report (summary, verdict, competencies, question breakdown) via LLM → enhanced heuristic fallback.
- **auth_service** — bcrypt hashing + python-jose JWT (HS256).

## 3. The 3-tier resilience model

Every feature works without external services, in this order:

1. **LLM available** (Groq key set) → best output (natural-language reasoning, interview report).
2. **LLM unavailable** → rule-based output from local JSON + embeddings.
3. **DB unavailable** → job matching falls back to the on-disk seed file; everything else keeps working (only persistence/identity fails).

This is a hard design rule — never remove a fallback path.

## 4. Data flow (request → response)

Example: `GET /recommendations/me`
1. Browser → proxy `/api/recommendations/me` (cookie attached as `Authorization: Bearer`).
2. FastAPI `get_current_user` decodes JWT, loads the `users` row.
3. Router loads the user's `profiles` row (404 if none).
4. `recommend_roles()` scores roles from stored skills/interests; `enhance_recommendations()` calls Groq (or not).
5. Response is Pydantic-validated and returned as JSON.

## 5. Security model

- **Passwords:** bcrypt (12 rounds default), never stored in plaintext.
- **Tokens:** JWT (HS256) signed with `SECRET_KEY` from env; `sub` = user id;
  expiry = 7 days (`JWT_EXPIRE_MINUTES`). `python-jose` decode is exception-safe.
- **Cookie:** `margito_token` — **httpOnly** + `SameSite=Lax` + `Path=/`
  (set by Next.js route handlers). Production must add `Secure`.
- **Backend trust boundary:** the backend never trusts the cookie — it requires
  an `Authorization: Bearer` header on every protected route and re-checks the
  user row in the DB on each request.
- **CORS:** restricted to `FRONTEND_URL` + localhost:3000, `allow_credentials=True`.
- **Validation:** all inputs go through Pydantic models (strict types, length/
  range constraints, e.g. password ≥ 8 chars with letters+digits, skills 1–5).
- **Envelope of safety:** LLM and DB are treated as untrusted/unreliable; all
  failures are caught and degrade to fallbacks (never 500 by design, never leak
  internals — `detail` messages are sanitized).

## 6. Frontend architecture

- **Routing:** Next.js App Router. Protected app routes (`/dashboard`, `/onboarding`,
  `/recommendations`, `/roadmap`, `/resume`, `/jobs`, `/interview`) are guarded by
  `proxy.ts` (Next 16 convention; cookie presence — `/jobs` stays public there) **and**
  client-side session state.
- **Onboarding gate:** client-side, in `lib/auth.tsx`. `onboarded` is derived from
  `GET /profiles/me` (404 = not onboarded; other errors are lenient). A guard redirects
  non-onboarded users away from `/dashboard`, `/recommendations`, `/roadmap`, `/resume`,
  `/interview`, `/jobs` **and `/`** → `/onboarding`; onboarded users are redirected away
  from `/onboarding`, `/login`, `/signup` → `/dashboard`. During the lock the navbar
  shows only "Log out" and the logo is an inert span.
- **State:** a single React `AuthProvider` holds the current user; pages fetch
  their own data client-side with `lib/api-client.ts` (no external data lib).
- **API access:** `lib/api-client.ts` targets the same-origin `/api` prefix, so
  the browser never needs the backend host. All auth is via cookie.
- **Design system:** Tailwind v4 CSS-first tokens (`@theme` in `app/globals.css`),
  hand-rolled UI primitives (`components/ui/`), framer-motion for motion, lucide-react
  for icons.

## 7. Key engineering decisions (summary — full detail in DECISIONS.md)

- MongoDB → **PostgreSQL + pgvector** (single relational store; vectors in the same DB).
- Custom JWT auth (httpOnly cookie) instead of NextAuth — full control, fewer deps.
- Groq as the single LLM provider with rule-based fallback everywhere.
- Interview voice: v1 used the browser **Web Speech API** (free, no keys). The
  current mode is a **real-time full-duplex streaming conversation** (Vapi-style)
  over a single WebSocket: browser **Web Speech** STT (final transcripts as JSON
  frames, free) → **Groq streaming LLM** (`llm_stream` token deltas, split into
  sentences) → **edge-tts streaming TTS** (`stream_speech`, MP3 chunks sent as
  they finish, free). **Barge-in** via an `interrupt` frame (or a new utterance)
  cancels the in-flight LLM/TTS mid-stream. The client echo-filters the agent's
  own voice using the server's cumulative `partial` events. Groq Whisper
  (`stt.py`) remains as a binary-audio fallback. Text + push-to-talk modes
  remain as fallbacks.
- Embeddings via local scikit-learn HashingVectorizer (no API cost).
- Onboarding is a **hard client-side gate** covering every feature + `/` + the logo until
  a profile exists; the profile is collected via an **8-step industry-level wizard** into
  an analysis-grade schema (schema changes via idempotent `migrate_profile_fields.py` until
  alembic). See `DECISIONS.md`.
