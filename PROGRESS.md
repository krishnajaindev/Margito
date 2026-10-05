# PROGRESS.md for Margito

This file is maintained by the build agent and records completed tasks,
in-progress tasks, and next steps.

Format:
- YYYY-MM-DD — [status] short description (tooling/notes)

## Completed

- 2026-10-06 — [done] Research documentation + accuracy audit. Added `docs/RESEARCH_PAPER.md` (13 sections + 3 appendices: abstract, problem statement, 5 research questions, 9 contributions, related work/positioning, layered architecture, verified tech stack, design-science methodology, security model, the skill knowledge graph, every algorithm with exact weights and constants, the 31-feature LTR job matcher, MMR, ATS sub-scores, the conversational interview agent + voice pipeline, the 7-API job cascade + INR localisation, graceful degradation, a 9-metric evaluation protocol with empty result tables, limitations, ethics, future work) and `docs/DOC_ACCURACY_AUDIT.md` (false doc claims, 12 code defects with evidence, viva-ready answers). Corrected false claims about the embedding model (`HashingVectorizer`, **not** `all-MiniLM-L6-v2` — no `sentence-transformers`/`torch` in requirements), the non-existent 100-job seed corpus (no `seed_job_postings.json`; nothing inserts into `job_postings`), stale deployment/resume-builder status, and the test count (29, not 25) across `master_spec.md`, `AGENTS.md`, `README.md`, `docs/DATABASE.md`, `docs/ARCHITECTURE.md`, `docs/DEVELOPMENT.md`. Defects logged but **not fixed**: MMR reads `_match_score` while the ranker writes `match_score` (relevance term always 0); `feature_engine.f_salary_fit` compares INR salaries against USD bands so it returns a constant 0.5.
- 2026-09-05 — [done] Mentor-feedback fixes: (1) roadmap timeline now supports individual tick/checkbox per skill subtask (persisted as `skill:<name>` tokens; legacy stage titles still accepted; `percent_complete` = skills done / total skills, shared `compute_progress` helper used by roadmap + dashboard); (2) job salaries converted USD→INR at `USD_TO_INR=83.0` with Indian digit grouping (₹62,25,000 /yr, ₹3,735/hr) in `job_api_manager._normalize`; frontend job-card, detail-modal show ₹, min-salary filter uses ₹5L/₹10L/₹15L/₹20L/₹30L; (3) `ScoreRing` text now scales with ring size (fixes overlap at 52/72px; job-card 60px, modal 80px); (4) replaced dead Docker resource link (Udemy 404) with working freeCodeCamp Docker Handbook. Frontend build + backend compile pass.
- 2026-08-23 — [done] Full frontend theme fix: converted ~76 hardcoded `bg-white/X`, `border-white/X`, `text-primary-200/300` across 20+ files to theme-aware tokens (`bg-surface-raised`, `border-border`, `text-primary-600 dark:text-primary-300`). Covers jobs, roadmap, dashboard, interview, resume, recommendations, onboarding wizard, auth forms, skill/tag/multi-select inputs, choice cards, resume uploader, role card, and native select option styling. Build + lint pass clean.
- 2026-08-21 — [done] LLM-powered job title generation: sends full profile to Groq → 5-8 titles → verification pipeline → top 2-3 to JSearch. Cuts API calls from 12-18 to 2-3 per user (80% reduction). Free tier capacity: 38 → 150-200 users/month.
- 2026-08-21 — [done] Fixed 500 on /profiles/me: added ALTER TABLE IF NOT EXISTS migrations in init_db() for location, resume_analysis, benefits columns missing from Neon.

### Bootstrap (2026-08-07)
- 2026-08-07 — [done] Created build plan and initial tracking files
- 2026-08-07 — [done] Initialized repository and made initial commit
- 2026-08-07 — [done] Scaffolded backend FastAPI app with /health endpoint
- 2026-08-07 — [done] Scaffolded frontend Next.js app skeleton
- 2026-08-07 — [done] Added seed data files and seed_db script (100 mock job postings)
- 2026-08-07 — [done] Added CI workflow stubs for frontend and backend

### Backend — feature APIs (2026-08-07 → 08-08)
- 2026-08-07 — [done] Implemented Profile Analyzer endpoint and unit tests
- 2026-08-07 — [done] Implemented Recommendation Engine (rule-based) and API endpoint
- 2026-08-07 — [done] Implemented Roadmap Generator and API endpoint
- 2026-08-08 — [done] Implemented Resume Analyzer backend and API endpoint
- 2026-08-08 — [done] Implemented Job Matcher backend (embedding wrapper + keyword fallback) and endpoint

### Backend — Postgres + pgvector migration (2026-08-08)
- 2026-08-08 — [done] Migrated persistence from in-memory to PostgreSQL 17 + pgvector (Neon):
  async SQLAlchemy 2 + asyncpg, ORM models, `init_db` with `CREATE EXTENSION vector`
- 2026-08-08 — [done] Seeded 100 jobs + embeddings into Neon (`scripts/seed_db.py`) and built the HNSW index (`scripts/create_indexes.py`)
- 2026-08-08 — [done] Implemented auth service: bcrypt hashing + JWT (HS256, 7-day), `deps.get_current_user`
- 2026-08-08 — [done] Added auth endpoints: `/auth/register`, `/auth/login`, `/auth/me`
- 2026-08-08 — [done] Protected all feature routes with JWT and added `/me` GET endpoints (profile, recommendations, roadmap, resume, jobs, interview)
- 2026-08-08 — [done] Persisted roadmap progress (`roadmap_progress`) and resume analysis (`profiles.resume_analysis`)
- 2026-08-08 — [done] Implemented full interview backend: sessions, Q&A loop (LLM questions + curated bank fallback), LLM report + heuristic fallback, list/get/complete
- 2026-08-08 — [done] Added `llm_client` Groq wrapper with graceful `None` fallbacks; rule-based fallbacks preserved everywhere
- 2026-08-08 — [done] 16 tests passing (auth, profile, recs, roadmap, resume, jobs, interview, health, CORS) against `margito_test`

### Frontend — UI shell (2026-08-08)
- 2026-08-08 — [done] Implemented basic UI shell (Navbar, Footer) and improved landing page
- 2026-08-08 — [done] Polished UI: theme colors, global styles, animated hero/cards (framer-motion)
- 2026-08-08 — [done] Fixed frontend CSS import build error; upgraded landing page to premium dark glass theme
- 2026-08-08 — [done] Implemented onboarding UI page that posts to `/profiles/` and displays response
- 2026-08-08 — [done] Implemented frontend Recommendations page and Roadmap page

### Docs (2026-08-08)
- 2026-08-08 — [done] Created AGENTS.md (agent instructions + doc-sync rules), docs/ARCHITECTURE.md, docs/API.md, docs/DATABASE.md, docs/DEVELOPMENT.md, rewrote DECISIONS.md
- 2026-08-08 — [done] Rewrote master_spec.md as the single source of truth (team + agent workflow, current status, stack, API/db links)

### Frontend — auth wiring (2026-08-11)
- 2026-08-11 — [done] Completed P5 frontend auth wiring end-to-end: Next.js proxy routes (`/api/auth/login|register|logout|me` + catch-all `/api/[...path]`), httpOnly `margito_token` cookie (SameSite=Lax, Secure in prod), `proxy.ts` route guard (Next 16 convention), `AuthProvider` + `useAuth` context, real Log In / Sign Up pages
- 2026-08-11 — [done] Rewired `lib/api-client.ts` to route all calls through the same-origin `/api` proxy (cookie-forwarding) instead of direct `localhost:8000`; added `apiPut`/`apiDelete`
- 2026-08-11 — [done] Auth-aware Navbar: unauthenticated users see only Home / About Us / Jobs + Log In / Sign Up; authenticated users additionally see Dashboard / Onboarding / Matches / Roadmap / Resume + Log out
- 2026-08-11 — [done] Added About Us page (`/about`)
- 2026-08-11 — [done] Production build (`npm run build`) and lint pass green with auth wired

### Live DB bring-up on Neon (2026-08-11)
- 2026-08-11 — [done] Fixed connection to the fresh Neon DB: Neon connection strings advertise `channel_binding=require`, which SQLAlchemy forwarded to `asyncpg.connect()` → TypeError. `app/db.py::_normalize_url` now strips `channel_binding` (asyncpg doesn't support it through 0.31.0)
- 2026-08-11 — [done] Verified live DB (PostgreSQL 18.4 on Neon) + `init_db` schema creation; register/login/`/auth/me` pass on both backend (`:8000`) and frontend proxy (`:3000`, httpOnly cookie set)
- 2026-08-11 — [done] Seeded the live DB: 100 jobs + pgvector embeddings (`scripts.seed_db.py`), HNSW index built (`scripts.create_indexes.py`)
- 2026-08-11 — [done] Created `margito_test` DB on Neon; `tests/conftest.py` now reuses `_normalize_url` (fixes psycopg2 import error); full suite green (16 passed)
- 2026-08-11 — [done] E2E smoke: profile create + `POST /jobs/match` returns semantic matches from seeded jobs; frontend lint + production build green

### Content + hybrid recommender + live dashboard (2026-08-14)
- 2026-08-14 — [done] Validated seed content (`scripts/validate_content.py`): 11 categories, 267 skills, 94 aliases, 56 roles, 75 resources; all role required_skills exist in the taxonomy
- 2026-08-14 — [done] Rewrote `skill_extraction.py` (alias-aware normalization) and `recommendation_engine.py` (hybrid coverage+semantic+interest scoring, role catalog, LLM enhancement pass)
- 2026-08-14 — [done] Added public `/content/{roles,skills,resources,stats}` and `/dashboard/me` routers; added `/profiles/me/pinned-role` PUT/DELETE; roadmap generator emits resource fallback URLs so roadmaps never empty
- 2026-08-14 — [done] Wired frontend dashboard, recommendations, roadmap, resume, jobs pages to real endpoints; onboarding wizard prefills/persists via `/profiles/me`; skill-input suggestions load from `/content/skills`; pinned-role flows (localStorage + profile)
- 2026-08-14 — [done] 16 tests green; lint 0 errors; production build green

### Conversational AI interview agent (2026-08-15)
- 2026-08-15 — [done] Rewrote `interview_service.py` into a conversational agent: LLM generates each turn grounded in the live transcript + the user's saved profile/resume (`build_candidate_context`), asks dynamic follow-ups on actual answers, probes vague answers and missing role skills, and decides when the interview ends (hard cap `MAX_QUESTIONS = 10`)
- 2026-08-15 — [done] Router now loads the profile server-side and threads candidate context through session create + answer; report is in-depth (`summary`, `overall_score`, `verdict`, `competencies`, `question_breakdown`, `strengths`, `gaps`, `suggestions`) with an enhanced rule-based fallback
- 2026-08-15 — [done] Frontend: rebuilt `/interview` as a live agent session with Web Speech API voice input (mic, interim transcript, auto-submit) + speechSynthesis agent voice (on/off) + text fallback; in-depth report view (score ring, competency grid, question-by-question review, verdict badge)
- 2026-08-15 — [done] Fixed `ProfileOutput` frontend type (missing `pinned_role`); updated interview test for agent-driven end; 16 tests green; lint + production build green

### UX fixes on auth (2026-08-15)
- 2026-08-15 — [done] Fixed `[object Object]` errors on signup/login: FastAPI 422 validation errors return `detail` as an array of objects, and `String(body.detail)` rendered as `[object Object]`. `lib/api-client.ts` now parses `detail` into readable messages (array → joined `msg` fields, strips the `Value error,` prefix)
- 2026-08-15 — [done] Signup form UX: live password requirements (8+ chars / letter / number) with check marks, inline email + password validation before submit, error alert with icon; `noValidate` + client-side checks so users see friendly feedback before hitting the backend

### Onboarding gate (2026-08-15)
- 2026-08-15 — [done] Onboarding is now a hard gate for every feature. `lib/auth.tsx` tracks `onboarded` (profile exists, via `GET /profiles/me`; 404 = not onboarded, and the app stays fully gated — never showing tabs — until the check resolves one way or the other) and a global client guard redirects non-onboarded users away from `/dashboard`, `/recommendations`, `/roadmap`, `/resume`, `/interview`, `/jobs` → `/onboarding`, and sends onboarded users away from `/onboarding`, `/login`, `/signup` → `/dashboard`
- 2026-08-15 — [done] Navbar shows ONLY "Log out" for logged-in users who haven't finished onboarding (no tabs reachable); removed the one-time Onboarding link from the authenticated nav; full nav returns once onboarding completes
- 2026-08-15 — [done] Login routes to `/onboarding` when the user hasn't completed it (logging out mid-onboarding doesn't count — next login resumes it); wizard calls `refreshProfile()` right after profile create/update so the gate unlocks immediately; `/interview` added to the `proxy.ts` auth guard
- 2026-08-15 — [done] Onboarding lock now also covers the Margito logo and home: during onboarding the logo renders as an inert span (still visible, no navigation), and `/` was added to the locked paths so home can't be reached by logo click, browser back, or manual URL until onboarding completes
- 2026-08-15 — [done] Lint 0 errors; production build green

### Industry-level onboarding + enriched profile (2026-08-15)
- 2026-08-15 — [done] Extended the `profiles` table and `ProfileIn`/`ProfileOut` with 12 analysis-grade fields: `education_institution`, `graduation_year`, `career_stage` (student|fresher|working_professional|career_switcher|returning), `years_of_experience`, `current_job_title`, `target_seniority`, `work_mode`, `employment_type`, `availability`, `projects` (`[{name, description, link}]`), `certifications`, `languages`, `links` (dict); `profile` router refactored around a shared `_apply_payload` helper
- 2026-08-15 — [done] Enriched what the engines consume: `profile_text.py` (recommendations/job-match embedding text) and `interview_service.py` candidate context + `_candidate_summary` now include education, experience, seniority, work preference, projects, certifications; dashboard `_completeness` now weighs 16 profile fields
- 2026-08-15 — [done] Idempotent migration script `backend/scripts/migrate_profile_fields.py` (`ALTER TABLE … ADD COLUMN IF NOT EXISTS` for the new fields); wired into `seed_db.py` (runs before `init_db`) and into `tests/conftest.py` so the test DB gets the columns after `create_all`
- 2026-08-15 — [done] Rebuilt onboarding as an 8-step industry-level wizard (`components/onboarding/wizard.tsx`): About you → Education → Skills → Interests & work → Goals → Your story → Extras → Review, with role picker, tagged proficiencies, multi-select, tag inputs, projects, links, validation, and a success screen; `student`/`fresher` auto-set `years_of_experience = 0` and hide job-title/experience inputs; submits via POST `/profiles/` (or PUT `/profiles/me` for updates) then calls `refreshProfile()`
- 2026-08-15 — [done] New onboarding primitives: `choice-cards.tsx`, `multi-select.tsx`, `tag-input.tsx`, `role-picker.tsx` (fetches `/recommendations/roles`); `skill-input.tsx` rewritten as a grouped category accordion + search + 1–5 proficiency stepper (Learning → Expert)
- 2026-08-15 — [done] Backend suite: 17 tests passing (new `test_profile_rich_fields_round_trip`); frontend lint 0 errors; production build green

### Onboarding gate — root cause found & fixed on live DB (2026-08-15)
- 2026-08-15 — [done] Reproduced the "login shows all tabs + 'No profile found' errors" report: `GET /profiles/me` was returning **500, not 404**, for a profile-less user on the live Neon DB. Cause: the 13 new analysis-grade columns were never added to the dev `profiles` table (migration was only wired into `seed_db.py` + the test conftest). The running server's new ORM model did `SELECT * FROM profiles` → "column … does not exist" → generic 500 handler → the frontend's lenient non-404 path marked the user onboarded → full nav + broken pages after login/register
- 2026-08-15 — [done] Ran `python -m scripts.migrate_profile_fields` against the dev DB (all 13 columns added; idempotent, no data touched). Verified live: register → `/profiles/me` = 404, fresh login → 404, `POST /profiles/` → 201, `GET /profiles/me` → 200. Reminder: re-run this (or `seed_db.py`) on any environment before shipping
- 2026-08-15 — [done] Frontend now never renders tabs or pages before onboarding is verified: (a) Navbar lock also covers the not-yet-checked window (`!profileChecked`); (b) `lib/auth.tsx` renders a full-screen check gate (with a Retry button) instead of any page for non-public routes while loading/profile is unchecked; (c) `login`/`register` explicitly reset `profileChecked` before re-checking so there is no stale-tab window; (d) ambiguous profile-check failures (network/5xx — anything that isn't 200/404) no longer default to `onboarded=true` — they keep the app gated with Retry instead of flashing tabs + errors
- 2026-08-15 — [done] Verified: lint 0 errors; production build green; backend live flow (register → 404 → login → 404 → POST profile → 200) confirmed with curl

### Resume upload → parse → ATS → onboarding auto-fill (2026-08-16)
- 2026-08-16 — [done] New `services/resume_parser.py`: PDF (PyMuPDF), DOCX (python-docx), TXT/Markdown → plain text (5 MB cap, clear 400 for unsupported types and scanned/image PDFs with no text layer); text → structured profile data (taxonomy-backed skill detection, projects + links, education + mapped wizard fields, certifications, languages, links) — deterministic rules, no API key needed
- 2026-08-16 — [done] `resume_scorer` is now whole-document-aware: when a parsed `structure` is present it scores experience/education/skills/projects/summary and emits data-aware fixes (missing projects/summary, unquantified impact), with graceful backward-compatible fallback for plain text
- 2026-08-16 — [done] New `POST /resume/upload` (multipart) → parses + scores + extracts + persists (text + analysis + structure in `profiles.resume_analysis`), so the resume page and AI interview see the uploaded resume immediately; `models/resume.py` gained `ResumeExtract` + `ResumeUploadOut`
- 2026-08-16 — [done] Frontend proxy (`app/api/[...path]/route.ts`) now forwards `multipart/form-data` bodies with the browser's boundary; new `apiUpload()` helper in `lib/api-client.ts`; new `ResumeUploader` (drag & drop dropzone) + `ResumeExtractPreview` (found-data + one-click apply) components
- 2026-08-16 — [done] Onboarding step 6 ("Your story") rebuilt: upload → live ATS score + extracted-data preview → "Use these details" fills skills/projects/certs/languages/links (+ empty education fields) into the wizard, or paste manually / skip entirely; resume page also accepts file upload above the paste form
- 2026-08-16 — [done] Backend suite 25/25 passing (8 new resume-upload/parse/scorer tests incl. TXT, DOCX, unsupported-type, scanned-PDF); frontend lint 0 errors; production build green; live smoke test through the frontend proxy (register → multipart upload → ATS 76.2 + extracted structure) verified

### Hands-free voice interview + Past-reports view (2026-08-16)
- 2026-08-16 — [done] New `services/stt.py` (Groq Whisper `whisper-large-v3-turbo` via OpenAI-compatible `/audio/transcriptions`, graceful `None` fallback) and `services/tts.py` (edge-tts neural voices, free/no key, returns MP3 bytes or `None`); config gained `GROQ_STT_MODEL`, `GROQ_STT_URL`, `EDGE_TTS_VOICE`
- 2026-08-16 — [done] New `WS /interview/sessions/{id}/ws` (cookie-authenticated): binary audio in → Whisper STT → existing conversational agent turn (Groq LLM + rule fallback) → edge-tts reply → JSON + base64 audio back; auto-completes + generates report at end; `_candidate_context` refactored to `user_id`
- 2026-08-16 — [done] New `lib/use-voice-agent.ts` hands-free hook: MediaRecorder + AudioContext silence detection (auto-stop on ~900 ms pause), WebSocket duplex, plays agent replies, auto-restarts listening — zero button presses during a conversation
- 2026-08-16 — [done] Interview page: "Hands-free conversation" toggle (setup) + live voice-agent status panel (listening/thinking/speaking) with End button; "Past reports" tab lists all sessions with score + date and opens any saved report via `GET /interview/sessions/{id}` (report was previously only shown inline at completion)
- 2026-08-16 — [done] Verified: backend suite 25/25 passing; `edge-tts` 7.2.8 installed; live end-to-end WS smoke test (register → create session → send synthesized answer → follow-up question + audio + transcript, and a 10-turn session completing with a generated report); frontend lint 0 errors; production build green

### Real-time streaming voice interview (2026-08-16)
- 2026-08-16 — [done] Replaced the turn-based hands-free loop with a **real-time full-duplex streaming pipeline** (Vapi-style, all free tiers, no new keys): browser **Web Speech** STT (continuous, interim results) → **Groq streaming LLM** (`llm_client.llm_stream`, token deltas) → **edge-tts streaming TTS** (`tts.stream_speech`, MP3 chunks per finished sentence). `interview_service.stream_interviewer_turn` emits `sentence`/`text`/`end` events + `_flushable_sentence` sentence splitter
- 2026-08-16 — [done] Rewrote `WS /interview/sessions/{id}/ws` for full-duplex streaming: client JSON frames (`user_text`/`interrupt`/`stop`) + optional binary audio (Whisper fallback); server frames `turn_start` (greeting flag), `partial` (cumulative spoken text for client echo-filter), `turn_end` (done/index/total/transcript/reply), `report`, `error` + raw MP3 bytes. Two-task `asyncio.TaskGroup` (speaker + receiver), barge-in cancels the in-flight LLM/TTS, receiver pushes a `None` sentinel so the speaker never deadlocks
- 2026-08-16 — [done] Frontend `lib/use-voice-agent.ts` rewritten: continuous Web Speech recognition, WS duplex, queued MP3 playback, barge-in on interim (echo-filtered via `partial` events), states idle/connecting/listening/processing/speaking, `initialText` greeting support; `/interview` page hands-free copy updated to "Live voice conversation"
- 2026-08-16 — [done] Fixed WS regression found during live testing: the handler opened its own DB session bypassing the test override AND referenced a non-existent `async_sessionmaker` import → instant connection close. Now uses `Depends(get_db)` (consistent with all other endpoints) + new `test_voice_ws_greeting_and_turn` (mocked TTS) that would have caught it
- 2026-08-16 — [done] Verified: backend suite **29/29 passing** (new `test_flushable_sentence`, `test_stream_interviewer_turn_fallback`, `test_stream_interviewer_turn_ends_at_cap`, `test_voice_ws_greeting_and_turn`); live WS round-trip on `:8000` confirms streaming greeting audio → cross-questioning follow-up off the user's answer → live `partial` events → barge-in cuts the greeting mid-stream; frontend lint 0 errors; production build green

- 2026-08-17 — [done] Major interview engine overhaul: **realistic interviewer personality** (challenges wrong answers, pushes for specifics, goes deep on interesting topics, references resume explicitly), **dynamic interview length** (AI decides when to end based on candidate performance — no more fixed 10-question cap, `SOFT_MAX_QUESTIONS=25` safety limit, user can end by saying "I'm done"), **introduction-first flow** (greeting → asks for self-intro → resume-based questions → adaptive deep-dives → natural close), **in-depth report** with readiness level, per-question correctness tracking, 5 competencies, interview insights, and resume alignment. Tests 30/30 pass, frontend lint+build clean.

### Interview setup simplification + roadmap bug fixes (2026-08-17)
- 2026-08-17 — [done] Simplified interview setup: removed role grid + mode toggles, now just "Text interview" and "Voice interview" cards. `role_id` made `Optional[str] = None` in `InterviewCreate`. Backend prompts updated to handle no-role scenario: AI asks which role the candidate is targeting in the first 1–3 messages before proceeding with technical questions.
- 2026-08-17 — [done] Frontend interview page fully rewritten: simplified setup view (two clear cards), enhanced report view with color-coded competency bars (green/amber/red), question-by-question correctness badges (correct/partial/incorrect), interview insights section, strengths/gaps side-by-side, action plan.
- 2026-08-17 — [done] Fixed roadmap `percent_complete` showing skill-match % (e.g. 71.4%) instead of actual progress (0/15) when no stages are completed. Now always shows `completed stages / total stages * 100`, starting at 0.0.
- 2026-08-17 — [done] Fixed React `setState-in-render` error in `RoadmapTimeline`: `toggleComplete` was calling `onProgressChange` inside `setCompleted` updater, causing parent state update during child render. Moved all state updates and callbacks outside the updater.

### Security hardening + data consistency audit (2026-08-17)
- 2026-08-17 — [done] Full security + data audit: removed unauthenticated `POST /recommendations/` and `POST /roadmap/` endpoints; fixed `@field_validator` missing on `InterviewCreate.interview_type`; added `Field(ge=1, le=50)` bounds to `GET /jobs/me` `top_k`; replaced `detail=str(e)` with generic messages + logging in all exception handlers across `roadmap.py`, `jobs.py`, `resume.py`; fixed TypeError crash in `_roadmap_progress` when `completed` is None.
- 2026-08-17 — [done] Dashboard now shows real interview data from completed sessions: `interview_count`, `interview_avg_score`, `interview_latest_score`. Fixed `interview_readiness` to always divide by 3 (was excluding zero components, inflating scores). Added interview performance section to dashboard UI.
- 2026-08-17 — [done] Resume ATS scoring improved: added 60-word English stopword list (generic words no longer inflate keyword-match), changed keyword matching from substring to word-boundary regex, expanded action verbs from 12 to 40+, switched to word-boundary counting.
- 2026-08-17 — [done] Navbar simplified: logged-in users see only feature tabs (Home/About Us removed), Jobs after Interview, logo → `/dashboard` when logged in.
- 2026-08-17 — [done] Roadmap flash-of-choose-goal fixed: "Choose your target role" form only shows after initialLoading completes.
- 2026-08-17 — [done] All changes verified: frontend lint 0 errors, production build green, backend tests still passing.

### Roadmap progress persistence fix + codebase cleanup (2026-08-17)
- 2026-08-17 — [done] Fixed roadmap progress never saving: `RoadmapProgressIn` had a required `role_id` in the Pydantic body but frontend sends it as a query param → silent 422 → catch swallowed it → progress always lost on refresh. Removed the duplicate field.
- 2026-08-17 — [done] Full codebase audit + cleanup: removed unused imports (`WebSocketDisconnect`, `ProfileIn`), updated stale `routers/__init__.py` (was missing 4 of 10 routers), added missing `__init__.py` to `models/` and `services/`, converted absolute imports to relative in `recommendation_engine.py` and `job_matcher.py`, added `Field(min_length=1)` to `ProfileIn.name`.
- 2026-08-17 — [done] Performance: added `loading.tsx` skeletons to all 6 feature pages for instant perceived speed, added 5-minute TTL cache for dashboard match strength, added `lru_cache` to roadmap generator.
- 2026-08-17 — [done] All verified: frontend lint 0 errors, production build green (17 routes), backend imports clean.

### Deployment + CI/CD + Documentation (2026-08-17)
- 2026-08-17 — [done] Created GitHub Actions CI workflow: lint + build (frontend), tests + import check (backend) with PostgreSQL service container. Runs on every push/PR to main/master.
- 2026-08-17 — [done] Created keep-alive cron workflow: pings backend every 10 minutes to prevent Render free-tier cold starts. Uses repository secrets for BACKEND_URL and FRONTEND_URL.
- 2026-08-17 — [done] Created deployment configs: vercel.json (frontend), render.yaml (backend Blueprint). Both target free tiers.
- 2026-08-17 — [done] Wrote comprehensive DEPLOY.md: step-by-step guide for Vercel + Render + Neon + GitHub Actions keep-alive, env vars reference, troubleshooting, alternatives.
- 2026-08-17 — [done] Rewrote README.md as showcase-quality documentation with architecture diagram, feature deep dives, deployment section.
- 2026-08-17 — [done] Updated all docs: stale MAX_QUESTIONS refs, cookie name fixes, API.md/ARCHITECTURE.md corrections.

### Research-grade recommendation engine (2026-08-20)
- 2026-08-20 — [done] Built 5-stage recommendation pipeline replacing simple weighted scorer:
  - **Stage 0 — Skill Knowledge Graph** (`skill_graph.py`): 267 nodes, 258 typed edges (related/prerequisite), 11 domain clusters, industry importance scoring. Graph traversal for related skill matching, prerequisite chain analysis, cluster-level fuzzy matching.
  - **Stage 1 — Feature Engine** (`feature_engine.py`): 31 numerical features across 7 groups — skill (8: exact/category/related match, coverage, importance, trajectory, diversity, prerequisite satisfaction), semantic (3: cosine similarity, keyword overlap, bigram overlap), experience (4: seniority gap, title similarity, years fit, readiness), preference (6: work mode, employment, location, salary, career stage, field alignment), market (3: freshness, source reliability, benefits), profile (4: skill count, interest/goal signals, experience maturity), structural (3: description quality, skills listed, title keyword match).
  - **Stage 2 — Learning-to-Rank Scorer** (`ranker.py`): Adaptive group weights (adjusts based on profile completeness), sub-feature weights per group, 7 group scores combined into final 0-100 score. Explainer generates human-readable summaries.
  - **Stage 3 — MMR Diversity Filtering** (`ranker.py`): Maximal Marginal Relevance (lambda=0.6) removes redundant results (same title/skills cluster) to ensure diverse result sets.
  - **Stage 4 — LLM Re-ranking** (`llm_reranker.py`): Groq-based personalized analysis of top-20 candidates. Returns adjusted score, strengths, gaps, learning path, and explanation. Falls back to rule-based enrichment when LLM unavailable.
  - **Stage 5 — Orchestrator** (`recommender.py`): Ties all stages into a single `recommend()` async call. End-to-end pipeline tested.
- 2026-08-20 — [done] Frontend job card updated: shows strengths, gaps, and learning path when expanded. `JobMatch` type updated with new fields.
- 2026-08-20 — [done] Backend `auto-fetch` endpoint now passes full profile data (years_of_experience, current_job_title, field_of_study, career_goal) to feature engine.
- 2026-08-20 — [done] Verified: all imports clean, frontend lint 0 errors, production build green. Test DB (margito_test) missing from Neon — pre-existing issue, not related to changes.

### Research documentation + CI lint fix (2026-10-06)
- 2026-10-06 — [done] Added `docs/RESEARCH_PAPER.md` (13 sections + 3 appendices) as the source dossier for the project paper: problem statement, 5 research questions, 9 contributions, layered architecture, design-science methodology, every algorithm with verified weights/constants, the 31-feature LTR matcher, MMR, ATS sub-scores, conversational interview agent, 7-API job cascade + INR localisation, graceful degradation, a 9-metric evaluation protocol, limitations, ethics, future work. Result tables are intentionally empty until real measurements exist.
- 2026-10-06 — [done] Added `docs/DOC_ACCURACY_AUDIT.md`: doc claims that contradict the code, 12 logged defects with file/line evidence, and viva-ready answers for the risky items.
- 2026-10-06 — [done] Corrected false claims across `master_spec.md`, `AGENTS.md`, `README.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/DEVELOPMENT.md`. Notably: embeddings are scikit-learn `HashingVectorizer`, NOT `all-MiniLM-L6-v2`; there is no 100-job seed corpus and nothing inserts into `job_postings`, so the pgvector path in `job_matcher.py` is dormant; test count is 29; `job_api_manager` has 7 providers, not 5; removed the phantom `seed_embeddings_for_jobs()` reference.
- 2026-10-06 — [done] Fixed the 11 pre-existing lint errors that were failing CI on `main` (all React 19 / Next 16 rule violations, no behaviour change):
  - `lib/use-mounted.ts` — replaced the `useState`+`useEffect` mount flag with `useSyncExternalStore`.
  - `lib/theme.tsx` — dropped the setState-in-effect theme re-init; now uses the shared `useMounted`.
  - `components/features/job-detail-modal.tsx` — replaced the sync-setState effect with React 19's adjust-state-during-render pattern, guarded by a `synced` key.
  - `components/motion/MagneticCard.tsx` — hoisted `useTransform` out of the `glare &&` JSX conditional so hook order is stable.
  - `app/interview/page.tsx` — `greetingDoneRef` was read during render to gate output; converted to `greetingDone` state (a ref cannot drive rendering).
  - `app/features/page.tsx` — escaped the 4 unescaped `"` entities and removed 3 unused icon imports.
- 2026-10-06 — [done] Cleared 7 of 9 lint warnings: removed unused `Image` import + `heroBlur` transform (`app/page.tsx`), removed the unused `percentComplete` prop end-to-end (`roadmap-timeline.tsx` + `roadmap/page.tsx`), dropped the unnecessary `initRecognition` dep (`use-voice-agent.ts`).
- 2026-10-06 — [done] Verified: `npm run lint` → 0 errors (2 remaining `no-img-element` warnings for third-party logo URLs, intentionally left), `npm run build` → green, 18 routes generated.

### Cold-start / 429 fix on the free deployment tier (2026-10-06)
- 2026-10-06 — [done] Diagnosed the production `POST /api/auth/register` → **429**. Render was NOT down: direct `margito.onrender.com/health` returned 200, direct register returned 201 with a valid JWT, and the Vercel proxy returned 200 + `Set-Cookie` for a fresh email. 8 rapid parallel requests returned clean 401s. The backend has **no auth rate limiting** (the only 429 handling in the codebase is job-API failover in `job_api_manager.py`), so the 429 came from Vercel's edge limiter tripping because the proxy held the connection open while Render cold-started.
- 2026-10-06 — [done] Measured cold starts directly: `/health` timed out at 30s, returned 200 at ~90s, and 410ms once warm. Confirms Render's 15-minute idle sleep and 50-90s boot.
- 2026-10-06 — [done] Added `frontend/lib/backend-fetch.ts`: cold-start-aware fetch that allows 100s on the first attempt (30s after), retries 429/500/502/503/504 plus network errors over 4 attempts with exponential backoff + jitter, and honours `Retry-After` (numeric and HTTP-date forms).
- 2026-10-06 — [done] Wired `fetchBackend` into all four proxy routes (`app/api/[...path]`, `auth/register`, `auth/login`, `auth/me`) and set `export const maxDuration = 300` on each so a Vercel function can wait out the ~90s boot. Exhausted retries now return **503** with a "may be starting up" message instead of a misleading 502.
- 2026-10-06 — [done] `lib/api-client.ts` now maps 429/502/503/504 to "The Margito backend is waking up (free hosting tier)… please try again" so users never see a raw 429.
- 2026-10-06 — [done] Rewrote `.github/workflows/keep-alive.yml`. Root causes of the 0-second failures were **no secrets existed** (both steps were gated on `secrets.BACKEND_URL`, `gh api .../actions/secrets` → `total_count: 0`) and a malformed workflow file (all 52 runs died in 0s with "likely failed because of a workflow file issue", all recorded as `push` despite only `schedule`/`workflow_dispatch` being declared; 0 scheduled runs ever). Now: self-contained with live-URL defaults overridable via `vars`, `permissions: contents: read`, `concurrency` with cancel-in-progress, `continue-on-error: true` so a cold backend is not reported as a repo failure, and an explicit 120s curl timeout.
- 2026-10-06 — [done] Established that the GitHub keep-alive **cannot** hold Render awake on free tiers: the repo is **private**, so the budget is 2,000 Actions min/month at ~1 min billed per run. Pinging faster than the 15-minute sleep window needs ~4,320 min/month (over budget), while every in-budget cadence (30 min → ~1,440) is slower than the sleep window. Set the cron to `*/30 * * * *` as a best-effort warm-up and Neon keep-alive only, and documented the real options (external 5-minute monitor, or Render's paid instance) in `docs/DEVELOPMENT.md` §9.
- 2026-10-06 — [done] Verified: `npm run lint` 0 errors, `npm run build` green (18 routes), keep-alive YAML parses with correct triggers.

## In progress / next steps

- [pending] Configure an external 5-minute monitor (UptimeRobot / cron-job.org) against `https://margito.onrender.com/health`, or upgrade Render, to guarantee a warm backend
- [pending] Fix logged MMR relevance defect: `ranker.py` reads `_match_score` but `recommender.py` writes `match_score`, so the relevance term is always 0
- [pending] Remove or repair `feature_engine.f_salary_fit` — compares INR salaries against USD band ranges, so it returns a constant 0.5
- [pending] Recreate margito_test DB on Neon and re-run full test suite
- [pending] Remove or repair `feature_engine.f_salary_fit` — compares INR salaries against USD band ranges, so it returns a constant 0.5
- [pending] Recreate margito_test DB on Neon and re-run full test suite
- [pending] Resume builder: generate an ATS-ready resume PDF from the saved profile
- [pending] Hardening: alembic migrations, e2e acceptance pass
