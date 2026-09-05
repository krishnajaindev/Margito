# DECISIONS.md — Engineering decisions log for Margito

This file captures assumptions and explicit decisions made during the build that
deviate from, clarify, or go beyond `master_spec.md`. **Add an entry whenever you
make a real decision** — a teammate's AI agent will read this before coding.

Format:
- YYYY-MM-DD — **Decision title** — what we chose and why. Links to code/docs.

---

- 2026-09-05 — **Per-skill roadmap completion (subtask ticks).** Mentor feedback
  asked for an individual tick on each roadmap subtask inside a main task/stage.
  We track completion per **skill** instead of per stage. `completed` in
  `roadmap_progress` now stores `"skill:<name>"` tokens; legacy whole-stage
  titles (e.g. `"Foundations"`) are still accepted and expanded to all of the
  stage's skills for backward compatibility. `percent_complete` =
  completed skills / total skills × 100 (was stages). Shared helpers
  `compute_progress()` / `ordered_completed()` in `services/roadmap_generator.py`
  are used by both the roadmap and dashboard routers so the numbers always agree.
  Frontend `roadmap-timeline` shows a checkbox per skill; a stage shows
  "Stage complete" automatically when every skill is checked.

- 2026-09-05 — **Job salaries in ₹ (INR).** Mentor feedback: show salaries in
  rupees, convert dollars, and let users filter by rupees (Indianize the site).
  Source job APIs (JSearch/Adzuna, etc.) return USD, so we convert in the
  backend normalization layer (`job_api_manager._normalize`) at
  `USD_TO_INR = 83.0`, emitting a localized `salary` string with Indian digit
  grouping (e.g. `₹62,25,000 - ₹99,60,000/yr`) and INR numerics in
  `min_salary`/`max_salary`. The jobs page min-salary filter uses
  ₹5L/₹10L/₹15L/₹20L/₹30L thresholds. Rate is a module constant — easy to
  change/refine later.

- 2026-08-21 — **LLM-powered job title generation.** The old approach
  generated 7-9 blind skill-combo queries (e.g. "Python React", "React senior")
  and sent each to JSearch — burning 12-18 API calls per user. With only
  500 requests/month on JSearch free tier, that limited us to ~38 users.
  New approach: send the full profile (skills, projects, experience,
  education, career goal) to Groq LLM, which generates 5-8 specific
  job titles with fit scores. A verification pipeline validates each
  title (skill relevance, seniority alignment, dedup). Top 2-3 titles
  are sent to JSearch (2-3 calls max). This stretches the free tier
  from 38 to ~150-200 users/month while improving relevance.

- 2026-08-21 — **Job cards: compact + detail modal.** The old card tried to
  show everything (description, skills, benefits, strengths/gaps, learning
  path) in one card, causing wildly varying heights. Redesigned as compact
  uniform cards (logo, title, company, location, score ring, 3 badges, 3
  skill chips). Full details open in a slide-in panel on click.

- 2026-08-21 — **ALTER TABLE migrations in init_db().** `create_all()` only
  creates tables — it never adds columns. Columns added to ORM models after
  initial deployment (location, resume_analysis, benefits) caused 500s on
  Neon. Added `ALTER TABLE IF NOT EXISTS` in `init_db()` as a lightweight
  migration strategy until alembic is set up.

- 2026-08-08 — **MongoDB → PostgreSQL + pgvector.** The spec originally said
  MongoDB. We switched to PostgreSQL 17 on Neon free tier because we need real
  vector search for semantic job matching and roadmaps; one relational store
  keeps users/profiles/jobs/sessions consistent (foreign keys, joins, ON DELETE
  CASCADE). Hosted on Neon (no server to admin, pgvector built in, SSL by
  default). Schema in `docs/DATABASE.md`, ORM in `backend/app/db_models.py`.

- 2026-08-08 — **Custom JWT auth (httpOnly cookie) instead of NextAuth.** Fewer
  dependencies, full control, and simple tests. Backend issues JWT (HS256, 7-day
  expiry, bcrypt passwords); the frontend stores it in an **httpOnly**
  `margito_token` cookie set by Next.js route handlers, so the browser
  never touches the token in JS. Docs: `docs/API.md` (auth), `docs/ARCHITECTURE.md` (§ 5).

- 2026-08-08 — **Groq as the single LLM provider, with rule-based fallback
  everywhere.** The spec listed OpenAI/Gemini/Pipecast as options. We use Groq's
  free tier (`llama-3.1-8b-instant`) for recommendations explanation, resume
  suggestions, and interview questions/reports. Every LLM call goes through
  `app/services/llm_client.py`, which returns `None` on any failure — callers
  fall back to deterministic rule-based output, so the product works with **no
  API key at all**. Tests deliberately run with the key cleared to exercise
  fallbacks. Never remove the fallback path.

- 2026-08-08 — **Local embeddings (`all-MiniLM-L6-v2`, 384-dim) instead of a
  paid embedding API.** Free, no network dependency after one-time model
  download, and 384-dim matches the pgvector column. Cost: the model must be
  loaded once per process (lazy singleton) and job embedding seeding is a batch
  script (`scripts/seed_db.py`, `POST /jobs/seed-embeddings`).

- 2026-08-08 — **Interview voice via browser Web Speech API, not Pipecat.**
  Spec listed Pipecat/Deepgram/ElevenLabs as an option. For v1 we use the free
  browser SpeechRecognition + speechSynthesis (no keys, no server streaming).
  If we need better fidelity later, Deepgram/ElevenLabs remain drop-in
  replacements behind the interview service.

- 2026-08-08 — **Tests run against a dedicated `margito_test` DB on Neon.**
  `tests/conftest.py` derives the test URL by swapping the database name. Tests
  create/drop tables, so dev data in `neondb` is never touched. LLM is disabled
  in tests so fallback paths are always covered.

- 2026-08-15 — **Interview is a conversational agent, not a fixed Q&A loop.** The
  LLM generates every turn from the full live transcript + the user's saved
  profile/resume (`build_candidate_context` in `interview_service.py`): dynamic
  follow-ups on actual answers, probes for specifics/measurable outcomes, and it
  decides when the interview ends (hard safety cap `MAX_QUESTIONS = 10`). Report
  is now in-depth (summary, overall score, verdict, competencies, per-question
  breakdown, strengths/gaps/suggestions). Rule-based fallbacks (per-role banks +
  resume-aware heuristics) still cover the no-LLM case.

- 2026-08-15 — **Voice input/output happens entirely in the browser via the Web
  Speech API** (SpeechRecognition mic + speechSynthesis agent voice), frontend-only
  in `frontend/lib/use-voice.ts`, with the backend staying text-based. This keeps
  the API clean and works with no keys; text answers remain a first-class fallback.

- 2026-08-08 — **No alembic yet — schema via `create_all`.** The spec mentioned
  alembic. For now `init_db()` (app startup) creates tables from
  `db_models.py`. Adopt alembic once schema churn requires real migrations
  (documented in `docs/DATABASE.md` § 6).

- 2026-08-11 — **Frontend auth wiring shipped (P5).** Completed the design from
  DECISIONS entry "Custom JWT auth": same-origin Next.js proxy routes under
  `frontend/app/api/` (`/auth/login|register|logout|me` + catch-all `[...path]`)
  forward the httpOnly `margito_token` cookie as `Authorization: Bearer`,
  and `lib/auth.tsx` (`AuthProvider` + `useAuth`) exposes auth state to the UI.
  `lib/api-client.ts` now routes every call through `/api/*` instead of direct
  `localhost:8000` — so feature pages authenticate automatically once logged in.

- 2026-08-11 — **Next 16 "proxy" convention, not `middleware.ts`.** Next 16
  deprecated the `middleware` file convention in favor of `proxy.ts`
  (`export function proxy`). The route guard for protected pages lives in
  `frontend/proxy.ts`; the mobile desktop guard protects `/dashboard`,
  `/onboarding`, `/recommendations`, `/roadmap`, `/resume`. `/jobs` stays
  public per product decision (public nav item), even though the job-matching
  API itself still requires auth.

- 2026-08-15 — **Onboarding is a hard gate, enforced on the client, and it
  covers the logo + home too.** `lib/auth.tsx` derives `onboarded` from
  `GET /profiles/me` (200 = onboarded, 404 = not onboarded; **any other
  response keeps the app gated on a full-screen check screen with a Retry
  button** — an unverifiable account never unlocks the nav or fires
  profile-dependent requests, which was the root cause of the "all tabs +
  'No profile found' errors after login" bug). A client guard redirects
  non-onboarded users away from `/dashboard`, `/recommendations`, `/roadmap`,
  `/resume`, `/interview`, `/jobs` **and `/`** → `/onboarding`, and the navbar
  renders only "Log out" with the logo as an inert span (visible, no
  navigation) until the check resolves. Rationale: an incomplete profile makes
  every feature broken or misleading, so we lock the whole app, not just
  feature tabs. `/jobs` stays reachable at the middleware level for anonymous
  users; the client gate only applies to logged-in users who haven't finished
  onboarding.

- 2026-08-15 — **Profile schema went analysis-grade; schema changes use an
  idempotent ALTER TABLE script until alembic lands.** Onboarding now collects
  career stage, experience, seniority, work preference, availability, projects,
  certifications, languages, and links so the recommendation/job-match
  embedding text, interview candidate context, and dashboard completeness have
  real signal. Because prod data exists on Neon, adding columns is done by
  `backend/scripts/migrate_profile_fields.py`
  (`ALTER TABLE … ADD COLUMN IF NOT EXISTS`, idempotent, also run by
  `seed_db.py` and the test conftest) rather than dropping tables — see
  `docs/DATABASE.md` § 6. Fields feed `build_profile_text` and
  `build_candidate_context`, and the dashboard completeness now weighs 16
  profile fields.

- 2026-08-16 — **Resume upload parsing is local + rule-based, no external API.**
  PDFs via PyMuPDF, DOCX via python-docx (both pure pip packages, no system
  binaries), TXT/Markdown directly. Structured extraction
  (`services/resume_parser.py`) is deterministic: taxonomy-backed skill
  detection, section-aware projects/education/certifications, URL classification
  — so it works offline and is unit-testable. Rationale: free, private, and
  consistent with the project's "everything works without an external key"
  rule; scanned/image PDFs (no text layer) are detected and the UI falls back to
  paste. An LLM extraction pass could be layered on later without changing the
  `extract_structure` contract.
- 2026-08-16 — **Resume upload is optional in onboarding and never blocks.**
  Step 6 offers upload → live ATS preview → one-click "Use these details" fill,
  but paste / manual entry / skipping stay available because not every user has
  a current resume. Uploaded text is saved into the profile so the resume page,
  recommendations/job embedding text, and the AI interview use it; the parsed
  `structure` is stored inside `profiles.resume_analysis` (no schema change).
- 2026-08-16 — **Hands-free voice interview uses Groq Whisper (STT) + edge-tts
  (TTS) over a WebSocket, not a vendor realtime/duplex API.** The browser
  records whole utterances (MediaRecorder + Web Audio silence detection in
  `lib/use-voice-agent.ts`), sends each one as a binary WebSocket frame to
  `WS /interview/sessions/{id}/ws`, and the backend runs Whisper STT → the
  existing Groq LLM turn → edge-tts speech back to the page, then auto-listens
  again — zero button presses. Rationale: Groq has no TTS (edge-tts is free and
  neural, no key), the existing interview engine already has a strong rule-based
  fallback, and keeping STT on the server lets all transcript + report logic
  live in one place. Turn-based (agent speaks, then listens) rather than
  full-duplex barge-in for v1. All old paths (push-to-talk via Web Speech,
  typed answers) remain as fallbacks when `GROQ_API_KEY` is missing or a step
  fails. Docs: `docs/API.md` (WS protocol), `docs/ARCHITECTURE.md` § 7,
  `backend/app/services/{stt,tts}.py`.
- 2026-08-17 — **Groq LLM switched from `llama-3.1-8b-instant` to `qwen/qwen3.6-27b`.** All previously advertised Llama models (`3.1-8b-instant`, `3.3-70b-versatile`, etc.) are now decommissioned or inaccessible on the user's Groq free-tier key. The only available chat model is `qwen/qwen3.6-27b`. Qwen3 defaults to "thinking" mode (`<think>` blocks that consume all tokens and produce no visible output), so every API call sends `"reasoning_effort": "none"` to disable thinking. The `_strip_think` safety net in `llm_client.py` remains for any model variant that ignores the flag. JSON mode (`response_format: json_object`) works on Qwen3 when thinking is disabled. Config: `backend/app/config.py` (`GROQ_MODEL`), `.env.example`.

- 2026-08-16 — **Real-time voice is a self-built streaming full-duplex pipeline
  (no Vapi / no paid realtime SDK), upgraded from the turn-based WS loop.** STT
  moved client-side to the browser **Web Speech API** (continuous + interim
  results, free, no key) which sends final transcripts as JSON frames; the LLM
  streams token deltas (`llm_client.llm_stream`, Groq) that the server splits
  into sentences (`_flushable_sentence`); edge-tts streams MP3 chunks per
  finished sentence (`tts.stream_speech`) so audio starts mid-generation.
  **Barge-in is real:** an `interrupt` frame (or any new utterance) cancels the
  in-flight LLM/TTS stream and the next turn starts immediately. The client
  echo-filters the agent's own voice using the server's cumulative `partial`
  events (rough word-overlap heuristic, no transcription of the agent's audio).
  Rationale: no free tier of a vendor realtime agent met the "talk like a human,
  interrupt, remember the whole conversation" bar without cost; the pieces we
  already had (Groq key, edge-tts, full-transcript memory) compose into the same
  UX at zero marginal cost. Binary audio (Groq Whisper) remains as the fallback
  STT path. Protocol + trade-offs: `docs/API.md`, `docs/ARCHITECTURE.md` § 7,
  `backend/app/routers/interview.py`, `frontend/lib/use-voice-agent.ts`.

- 2026-08-17 — **Dynamic interview length (AI-decided, not fixed 10 questions).**
  Removed the hardcoded `MAX_QUESTIONS = 10` cap. The interview length is now
  fully determined by the LLM based on the candidate's performance: the agent
  evaluates resume depth, technical/behavioral fit, and communication skills
  across 6-10+ exchanges and decides when it has enough signal to produce a
  meaningful report. A `SOFT_MAX_QUESTIONS = 25` safety cap prevents infinite
  loops. The user can also end explicitly by saying "I'm done" / "that's enough"
  etc. (detected by `user_wants_to_end()` regex). Frontend `Q X/Y` counter
  changed to `Q X` (no denominator). Code: `interview_service.py`
  (`SOFT_MAX_QUESTIONS`, `user_wants_to_end`), `interview.py` router.

- 2026-08-17 — **Realistic interviewer persona with challenging/adaptive behavior.**
  The system prompts now instruct the LLM to: (1) greet by name and ask for an
  introduction first, (2) reference specific resume items when asking questions,
  (3) challenge incorrect answers instead of agreeing, (4) push back on vague
  answers demanding specifics, (5) go deeper on interesting topics, (6) vary
  questions based on conversation flow instead of following a fixed script, and
  (7) decide when to end based on the candidate's demonstrated capability. Two
  separate prompt tracks: `_NONSTREAMING_PERSONA` (for REST API, returns JSON)
  and `_STREAMING_PERSONA` (for voice agent, ends with `COMPLETE_MARKER`).

- 2026-08-17 — **In-depth report with readiness level, correctness tracking, and
  interview insights.** Report generation now asks the LLM for:
  `readiness_level` (interview-ready / partially ready / early stage / not ready),
  `competencies` expanded to 5 (added problem_solving, experience_relevance),
  per-question `correctness` (correct / partially_correct / incorrect) +
  `candidate_answer` summary, `interview_insights` (what went well / what to
  improve / surprising moments), and `resume_alignment` (strong/partial/weak
  match). Fallback report updated to match. `max_tokens` raised to 2000.
  Frontend report view updated with readiness badge, correctness tags, and
  interview insights section. Code: `interview_service.py` (`generate_report`),
  `frontend/app/interview/page.tsx`, `frontend/lib/types.ts`.

- 2026-08-17 — **Interview setup simplified: no role grid, AI asks role during
  conversation.** Removed the role selection grid and behavioral/technical/mixed
  mode toggles from the interview setup UI. The page now shows just two options:
  "Text interview" and "Voice interview". The AI interviewer asks the candidate
  which role they're targeting during the first message when no `role_id` is
  provided. `role_id` in `InterviewCreate` is now `Optional[str] = None`; the
  backend prompts (`_NONSTREAMING_PERSONA`, `_STREAMING_PERSONA`) include a
  `role_instruction` block that adapts for no-role scenarios (first 3 turns ask
  for role before proceeding with technical questions).

- 2026-08-17 — **Roadmap `percent_complete` is always stage-completion %, never
  skill-match %.** Previously, `percent_complete` returned the fraction of
  required skills the user already had from their profile when no progress was
  saved, causing confusing UX (e.g., 71.4% with 0/15 milestones). Now it is
  always computed as `completed valid stages / total stages * 100`, starting at
  0.0 when no stages are marked complete. Code: `routers/roadmap.py` (`_roadmap`).

- 2026-08-17 — **React setState-in-render fix in `RoadmapTimeline`.** The
  `toggleComplete` function previously called `onProgressChange` (which updates
  parent state via `setSaving`) inside the `setCompleted` updater function,
  violating React's rule against updating one component while rendering another.
  Fixed by computing the new `Set` from the current state, calling
  `setCompleted`/`setLocalPct`/`onProgressChange` all outside the updater.
  Code: `components/features/roadmap-timeline.tsx` (`toggleComplete`).

- 2026-08-17 — **Security hardening: removed unauthenticated endpoints, fixed
  exception leaks.** Removed `POST /recommendations/` and `POST /roadmap/`
  (unauthenticated AI compute endpoints). Added `@field_validator` to
  `InterviewCreate.interview_type` (was dead code). Added `Field(ge=1, le=50)`
  bounds to `GET /jobs/me` `top_k` parameter. Replaced `detail=str(e)` with
  generic messages + server-side logging in all exception handlers across
  `roadmap.py`, `jobs.py`, `resume.py`.

- 2026-08-17 — **Dashboard now shows real interview data.** Added
  `interview_count`, `interview_avg_score`, `interview_latest_score` to the
  `GET /dashboard/me` response, computed from the `interview_sessions` table.
  Fixed `interview_readiness` to always divide by 3 (not exclude zero
  components, which inflated scores). Added interview performance section to
  dashboard UI showing count, average, and latest score. Fixed TypeError crash
  in `_roadmap_progress` when `completed` is None. Code: `routers/dashboard.py`,
  `frontend/lib/types.ts`, `frontend/app/dashboard/page.tsx`.

- 2026-08-17 — **Resume ATS scoring improved: stopwords + word-boundary
  matching.** Added a 60-word English stopword list so generic words ("the",
  "and", "for") no longer inflate keyword-match scores. Changed keyword
  matching from substring (`k in text`) to word-boundary regex
  (`re.search(rf"\b{re.escape(k)}\b", text)`). Expanded action verb list from
  12 to 40+ verbs and switched to word-boundary counting. Code:
  `services/resume_scorer.py`.

- 2026-08-17 — **Navbar simplified: logged-in users see only feature tabs.**
  Removed Home and About Us from the authenticated navbar. Jobs tab now appears
  after Interview. Logo links to `/dashboard` when logged in, `/` when not.
  Code: `components/layout/Navbar.tsx`.

- 2026-08-17 — **Roadmap flash-of-choose-goal fixed.** The "Choose your target
  role" form now only appears when `initialLoading` is false, preventing the
  flash when a user already has a pinned role and saved roadmap. Code:
  `frontend/app/roadmap/page.tsx`.

- 2026-08-17 — **Roadmap progress never saved: `RoadmapProgressIn` bug.**
  `RoadmapProgressIn` had a required `role_id` field in the Pydantic body, but
  the frontend only sends `completed` in the body (role_id comes as a query
  param). FastAPI silently 422'd, and the frontend's catch swallowed it. Removed
  the duplicate `role_id` from the request model. Code:
  `backend/app/models/roadmap.py`.

- 2026-08-17 — **Security hardening (batch 2): unused imports cleaned,
  `routers/__init__.py` updated, missing `__init__.py` added.** Removed
  unused `WebSocketDisconnect` (interview.py) and `ProfileIn`
  (recommendations.py). Updated `routers/__init__.py` to list all 10 router
  modules. Added empty `__init__.py` to `models/` and `services/` for
  package consistency. Changed absolute imports in `recommendation_engine.py`
  and `job_matcher.py` to relative imports. Added `Field(min_length=1)` to
  `ProfileIn.name`. Code: `backend/app/routers/__init__.py`,
  `backend/app/models/`, `backend/app/services/`,
  `backend/app/models/profile.py`.

- 2026-08-17 — **Performance: page-level loading skeletons + match caching.**
  Added `loading.tsx` to all 6 data-heavy feature pages (dashboard,
  recommendations, roadmap, resume, interview, jobs) for instant perceived
  speed. Added `_TTLCache` (5-minute TTL) for `_match_strength` in the
  dashboard to avoid redundant pgvector searches on every page load. Added
  `@functools.lru_cache` to `_generate_roadmap_cached` in roadmap generator.
   Code: `frontend/app/*/loading.tsx`, `backend/app/routers/dashboard.py`,
  `backend/app/services/roadmap_generator.py`.

- 2026-08-17 — **Deployment: Vercel (frontend) + Render (backend) + GitHub Actions
  keep-alive.** Chose Vercel for the frontend because it's purpose-built for
  Next.js with instant deploys, auto SSL, and free unlimited deploys. Chose
  Render for the backend because it natively supports Python/FastAPI, has a free
  tier with 750 hrs/mo, and works with the existing Neon database. The free-tier
  cold start problem (Render sleeps after 15 min idle) is solved with a GitHub
  Actions cron job that pings `/health` every 10 minutes. CI pipeline runs
  frontend lint + build and backend tests on every push/PR. Configs:
  `.github/workflows/ci.yml`, `.github/workflows/keep-alive.yml`,
  `frontend/vercel.json`, `render.yaml`, `DEPLOY.md`.
