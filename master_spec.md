# MASTER SPECIFICATION — Margito
# AI-Powered Career Guidance & Job Readiness System

> **README FOR READERS:** This file is the **single source of truth** for
> Margito. It is written so that a teammate can hand it (alone) to their
> AI agent and the agent can navigate the whole project correctly. Supporting
> detail lives in `docs/` (links inline below); `PROGRESS.md` is the running log;
> `DECISIONS.md` records engineering decisions; `AGENTS.md` is the agent's
> convention guide. **Keep this file in sync — see §1.**

---

## 1. TEAM & AGENT WORKFLOW (Read first)

### 1.1 How to use this document
- **If you are a person:** skim §2 (status), §3–5 (what we're building), then the
  relevant feature section when you work on it.
- **If you are an AI agent working in this repo:** read §2 (status) and §3 (stack)
  first, then `AGENTS.md` for commands/conventions, `docs/API.md` when touching
  endpoints, `docs/DATABASE.md` when touching data, `docs/ARCHITECTURE.md` for
  design, `docs/DEVELOPMENT.md` for setup, `PROGRESS.md` for what's done/pending,
  and `DECISIONS.md` for why things are the way they are.

### 1.2 MANDATORY sync rule (applies to every human and every agent)
Whenever you make a **major change**, update the docs in the **same commit/PR**:

| You changed…                       | You MUST also update                                    |
|------------------------------------|---------------------------------------------------------|
| API endpoint / request / auth      | `docs/API.md` (+ §8 below if core)                      |
| Database table / column / index    | `docs/DATABASE.md` (+ §7 below if schema-level)         |
| Architecture / services / flow     | `docs/ARCHITECTURE.md`                                  |
| Dependencies / setup / commands    | `docs/DEVELOPMENT.md`, `requirements.txt` / `package.json`, `.env.example` |
| Anything at all                    | `PROGRESS.md` (log it); real decisions → `DECISIONS.md` |
| Major feature / core change        | `master_spec.md` (status §2, stack §3, feature text)    |

**Spirit of the rule:** a teammate must be able to hand their agent
`master_spec.md` alone and have it navigate the project correctly. If your change
makes this file inaccurate, you broke the contract — fix it before merging.

### 1.3 Agent operating rules (for any agent given this file)
1. **Never ask the user product/design questions** — decisions are in this file.
   If genuinely ambiguous, make the conventional choice and log it in `DECISIONS.md`.
2. Interrupt the user only for: (a) a credential with no free-tier default
   (see §12), or (b) a hard blocker that would silently produce broken output.
3. **Every feature must keep working even without external AI** — all LLM calls
   have rule-based fallbacks. Never remove a fallback path (see `docs/ARCHITECTURE.md` §3).
4. **No half-finished features.** End every task runnable. Run the backend test
   suite and `npm run build` + `npm run lint` before you consider yourself done.
5. **Never commit secrets.** `.env`, `*.env`, `uvicorn*.log` are gitignored.
   New env var → add its name to `.env.example`.
6. Keep a running log in `PROGRESS.md` after every completed task.

---

## 2. CURRENT IMPLEMENTATION STATUS (as of 2026-08-16)

> This is a living status block — update it whenever you finish or abandon work.

### 2.1 Backend — DONE (29/29 tests passing)
- FastAPI service with async SQLAlchemy 2 + asyncpg on **PostgreSQL 17 + pgvector (Neon)**.
- Full auth: bcrypt + JWT (HS256, 7-day), `/auth/register|login|me`, JWT dependency
  protecting every feature route.
- All six features implemented behind authenticated routers with `/me` GET endpoints:
  **Profile** (GET/PUT `/me`, POST `/`, pinned-role), **Recommendations** (hybrid
  coverage × semantic × interest scoring + LLM explanations), **Roadmap** (4-stage
  timeline + persisted progress), **Resume** (heuristic ATS scoring + optional LLM
  suggestions + **file upload/parsing**, persisted), **Jobs** (live multi-API fetch + a
  31-feature, 7-group learning-to-rank scorer with MMR diversity and optional
  Cohere/LLM re-ranking; the pgvector path in `job_matcher.py` is implemented and
  indexed but dormant — no seed corpus exists, see the note in §2.1), **Interview** (a conversational AI agent —
  LLM-generated turns grounded in the live transcript + the user's profile/resume,
  dynamic follow-ups, agent-decided ending with a `SOFT_MAX_QUESTIONS = 25` cap, curated
  bank + heuristic fallbacks).
- **Resume upload (`POST /resume/upload`):** PDF (PyMuPDF) / DOCX (python-docx) /
  TXT / Markdown parsing, whole-document ATS scoring, and deterministic structured
  extraction (`services/resume_parser.py`) — skills (taxonomy), projects, education
  (+ mapped wizard fields), certifications, languages, links. Scanned/image PDFs and
  unsupported types return a clear `400`. The ATS scorer now accounts for the whole
  format (sections + projects + summary) when structure is available.
- **Profile is analysis-grade:** 12 extra fields (education institution + graduation
  year, career stage, years of experience, current job title, target seniority, work
  mode, employment type, availability, projects, certifications, languages, links)
  feed the embedding/matching text, the interview candidate context, and dashboard
  completeness. Added via idempotent `scripts/migrate_profile_fields.py`.
- Content APIs: `/content/{roles,skills,resources,stats}`; dashboard API:
  `/dashboard/me` (profile completeness, roadmap progress, resume strength, match
  strength, interview readiness).
- `llm_client.py` wraps Groq; every call degrades gracefully to `None`.
- **Real-time voice interview (`WS /interview/sessions/{id}/ws`):** full-duplex
  streaming pipeline (Vapi-style, all free tiers, no new keys) — browser **Web
  Speech** STT (continuous, interim results; final transcripts as JSON frames) →
  Groq **streaming** LLM (`llm_stream` token deltas, split into sentences) →
  **edge-tts streaming TTS** (`services/tts.py`, MP3 chunks per finished
  sentence, audio starts mid-generation). **Barge-in** via an `interrupt` frame
  cancels the in-flight LLM/TTS; the client echo-filters the agent's voice using
  the server's `partial` events. Groq Whisper (`services/stt.py`,
  `whisper-large-v3-turbo`) remains as the binary-audio fallback; everything
  still degrades to the conversational agent's rule-based path without
  `GROQ_API_KEY`.
- HNSW cosine index created on `job_postings.embedding`. **Note:** the table is
  provisioned but **not populated** — there is no seed job corpus in the repo, so
  the pgvector path in `job_matcher.py` is dormant; live job data comes from the
  external-API cascade (§6 Jobs). See `docs/RESEARCH_PAPER.md` §4.5/§10.1 and
  `docs/DOC_ACCURACY_AUDIT.md`. Curated data assets (verified): **56 roles /
  267 skills (265 after the `len>=2` filter) / 94 aliases / 11 categories /
  139 skills mapped to 278 learning resources (267 unique URLs)**.
- Tests run against a dedicated `margito_test` DB with LLM disabled.
- See `docs/API.md` (endpoints, incl. the WS protocol) and `docs/DATABASE.md` (schema).

### 2.2 Frontend — DATA-WIRED, INCLUDING VOICE INTERVIEW
- Landing, About Us, Navbar/Footer, onboarding wizard, and all feature pages
  (dashboard, recommendations, roadmap, resume, jobs, interview) — built on the design
  system (Tailwind v4 + framer-motion + lucide).
- **Auth wiring (P5) is DONE:** Next.js proxy routes (`/api/auth/login|register|logout|me` +
   catch-all `/api/[...path]`), httpOnly `margito_token` cookie (SameSite=Lax, Secure in
  prod), `proxy.ts` route guard (Next 16 "proxy" convention), `AuthProvider` + `useAuth`,
  polished Log In / Sign Up pages. `lib/api-client.ts` routes every call through the same-origin
  proxy and forwards the cookie; the backend still validates the JWT on each request.
- **Onboarding is a hard gate:** until a profile exists the navbar shows only Log out, the logo
  and every feature route (including `/`) are unreachable, and the user is funneled to
  `/onboarding`. The app renders a full-screen "Checking your account…" gate (with Retry) and
  never mounts tabs or pages until the `GET /profiles/me` check resolves (200 → onboarded,
  404 → not onboarded, anything else stays gated). The wizard itself is an **industry-level
  8-step flow** (About you → Education → Skills → Interests & work → Goals → Your story →
   Extras → Review) that collects the full analysis-grade profile (role picker, tagged skill
   proficiencies, projects, certifications, links, career stage/seniority/preference — see §8).
   Step 6 (**Your story**) lets the user **upload a resume** (PDF/DOCX/TXT/MD): the app parses
   it, shows a live ATS score + extracted-data preview (skills, projects, education, certs,
   languages, links), and one click fills those wizard fields — or the user pastes/fills
   manually or skips entirely.
- **Every feature page pulls the authenticated user's saved data** (profiles `/me`, resume
  `/me`, roadmap progress PUT), dashboard shows live numbers from `/dashboard/me`.
- **Interview page is a live conversational agent session:** two voice paths — the
  original Web Speech API push-to-talk (mic, interim transcript, auto-submit) +
  `speechSynthesis` agent voice, and a **Live voice conversation** mode (Vapi-style
  full-duplex: streaming Web Speech STT → streaming Groq LLM → streaming edge-tts
  audio, with real barge-in — just talk and interrupt anytime). A **Past reports**
  tab lists every completed session with its score and
  opens any saved report (overall score, verdict, competency grid,
  question-by-question review, strengths/gaps/suggestions).

### 2.3 Not started / known gaps
- **Build an ATS-ready resume from the saved profile** — the form component exists
  (`frontend/components/features/resume-builder-form.tsx`) but downloadable-PDF
  export is not finished.
- Alembic migrations (schema is `create_all`-based today) — see `docs/DATABASE.md` §6.
- **Deployment is DONE** — backend on Render, frontend on Vercel, DB on Neon; see
  `DEPLOY.md` for the full procedure and env configuration.
- **Seed corpus for `job_postings`** — the table and its HNSW index exist but hold no
  rows, so `job_matcher.py` (pgvector path) returns nothing. Live job data is served
  by the external-API cascade. See `docs/DOC_ACCURACY_AUDIT.md`.
- **Two silent defects** are logged in `docs/DOC_ACCURACY_AUDIT.md`: the MMR relevance
  term reads a mistyped key (`_match_score`) and therefore evaluates to 0, and
  `feature_engine.f_salary_fit` compares INR salaries against USD band ranges so it
  now returns a constant.

---

## 3. EXECUTIVE SUMMARY

**Product name:** Margito

**One-line pitch:** An AI-powered platform that takes a student or job seeker from
"I don't know what career fits me" all the way to "I got the offer" — through skill
analysis, career recommendations, a learning roadmap, resume optimization, semantic
job matching, and a realistic AI mock interview with actionable feedback.

**Who it's for:** students (career clarity), job seekers (skill improvement + faster
employment), college placement cells, and recruiters (future phase).

**What makes it different from LinkedIn / Naukri / Internshala / JobScan:** those each
solve one slice. This is the first **end-to-end single-session pipeline**: profile →
skill gap → recommendation → roadmap → resume fix → job match → live AI mock
interview with a generated report — one connected system, not five disconnected tools.

## 4. GOALS AND NON-GOALS

**Goals (v1 / MVP):** a working, demoable product with all 6 core features functional
end-to-end; entirely runnable on **free tiers**; startup-grade UI (not a bootcamp
project); **real AI** behind every feature (real embeddings, real LLM calls, real
ATS-style scoring) with graceful fallbacks; a codebase a judge or recruiter immediately
understands.

**Non-goals (v1):** payments; native mobile; non-English; recruiter dashboard UI;
phone-call interviews (browser-only); enterprise SSO.

## 5. COMPLETE FEATURE SPECIFICATION

### Feature 1 — Profile Analyzer
Turn unstructured input (background, education, interests, skills, goals) into a
structured profile. **8-step onboarding wizard** (About you → Education → Skills →
Interests & work → Goals → Your story → Extras → Review) → backend normalizes skills against
`data/skill_taxonomy.json` → stores one `profiles` row per user (including career stage,
experience, seniority, work preference, projects, certifications, languages, links) → user
sees a profile summary. Editable later from a settings page.
**Acceptance:** onboarding collects all analysis-grade fields in ≤ 8 steps; profile
persisted and re-editable; normalized skills + categories stored (see `docs/DATABASE.md`).

### Feature 2 — Recommendation Engine
Ranked 3–5 career roles by fit score, each with a human-readable explanation and the
top missing skills. Fit = rule-based scoring (skill coverage + interest boost), then an
optional LLM pass rewrites explanations. User can pin one target role (anchor for
roadmap + jobs). **Acceptance:** regenerates on profile edit; every card has a
machine-generated explanation; exactly one pinned role, changeable anytime.

### Feature 3 — Roadmap Generator
For the pinned role, a sequenced 4-stage timeline (Foundations → Core Skills →
Projects → Interview Prep). Each milestone: skills, why it matters, curated free/low-cost
resources (`data/learning_resources.json`), estimated hours, and a completion checkbox
**per skill subtask** (persisted as `skill:<name>` tokens).
Progress bar on top. Regenerates only on explicit action.
**Acceptance:** sequenced stages (not a flat list); progress persists per user; real
resource URLs.

### Feature 4 — Resume Analyzer
ATS-style score (0–100) with **sub-scores** (Keyword Match, Formatting/Parseability,
Section Completeness, Action-Verb Usage, Quantified Impact) and ≥5 concrete fixes.
Optional target job description for role-specific scoring. Input today is text; PDF/DOCX
parsing is a planned upgrade.
**Acceptance:** sub-scores shown, not one number; ≥5 actionable suggestions;
analysis persisted (`profiles.resume_analysis`).

### Feature 5 — Job Matching Module
Ranked job cards from a **live multi-provider fetch** (7-API cascade with health,
quota and rate-limit tracking) followed by a **31-feature, 7-group learning-to-rank
scorer** with rule-based adaptive re-weighting, **MMR diversity re-ranking**
(λ = 0.6), and optional **Cohere** cross-encoder + **LLM** re-ranking. Ranked cards:
title, company, match % (1–99), matched skills highlighted, missing skills flagged,
explanations, strengths/gaps/learning path. A pgvector cosine-search path over the
`job_postings` table also exists (`job_matcher.py`) with keyword-overlap fallback,
but is dormant because the table holds no rows (see §2.1).
**Acceptance:** vector- and feature-based (not keyword-only); explanation lists
contributing skills; every LLM/API dependency has a fallback provider; salaries
localised to ₹.

### Feature 6 — AI Interview Simulator (the differentiator)
Role-tailored **conversational AI agent** interview ending in an in-depth performance report.
**Current state:** DONE — live session where the agent generates each turn (LLM, else
curated bank + heuristics) grounded in the live transcript **and the user's saved profile
+ resume text** (loaded server-side). It asks dynamic follow-ups on the candidate's actual
answers, probes vague answers and missing role skills, and decides when the interview is
over (soft cap `SOFT_MAX_QUESTIONS = 25`, but typically ends sooner based on candidate
performance). Frontend supports **voice** via the browser
**Web Speech API** (SpeechRecognition input + speechSynthesis agent voice, both toggleable)
with a full text fallback. Ends with an in-depth report (summary, overall score, verdict,
competencies, question-by-question breakdown, strengths/gaps/actionable suggestions).
**Acceptance:** report generated from the actual transcript (references what the user
said); persona stays on-topic; adaptive follow-ups (not a static question list); runs
entirely on free tiers.

---

## 6. FINALIZED TECH STACK (as built — do not substitute without a DECISIONS.md entry)

### Frontend (`frontend/`)
- **Next.js 16 (App Router)** + **TypeScript 5.9** strict
- **Tailwind CSS v4** (CSS-first `@theme` tokens — no `tailwind.config.js`)
- **framer-motion** (motion components), **lucide-react** (icons),
  **class-variance-authority + tailwind-merge** (UI primitives)
- State: React built-ins (`AuthProvider` context + hooks). No external state/query libs.
- Data fetching: `lib/api-client.ts` → same-origin `/api/*` proxy (see §9)

### Backend (`backend/`)
- **FastAPI 0.141** (Python 3.11+) + **uvicorn**; **Pydantic v2** validation
- **SQLAlchemy 2 (async) + asyncpg**; **pgvector 0.3.6**
- **bcrypt** (password hashing), **python-jose** (JWT)
- **httpx** (outbound LLM calls), **scikit-learn HashingVectorizer** (embeddings),
  **scikit-learn** (vector ops)
- **pytest + pytest-asyncio** (tests), **alembic** (installed, not yet configured)

### Database
- **PostgreSQL 17 + pgvector** on **Neon** (free tier). Single relational store for all
  data — no separate vector DB. `job_postings.embedding` is `vector(384)` queried with
  `<=>` (cosine) over an **HNSW** index. Full schema: `docs/DATABASE.md`.

### AI / ML
- **Embeddings:** scikit-learn **`HashingVectorizer`** — 384-dim, L2-normalised, word
  unigrams+bigrams (`alternate_sign=False`, `n_features=384`, `ngram_range=(1,2)`).
  Chosen deliberately over a transformer encoder: **no model download, zero cold
  start, fixed dimensionality** so it satisfies pgvector `vector(384)` for free.
  Trade-off: it is a *lexical* (hashed n-gram) representation, not a neural one, so
  it misses synonym/distributional matches — which is part of why the skill knowledge
  graph exists. `requirements.txt` has **no** `sentence-transformers`/`torch`;
  swapping in `all-MiniLM-L6-v2` is future work.
- **LLM:** **Groq** (free tier, `qwen/qwen3.6-27b`) for recommendation reasoning,
  resume suggestions, interview questions and reports. Every call is wrapped in
  `services/llm_client.py` and **falls back to rules when unavailable.**
- **Interview voice (done):** real-time full-duplex streaming — browser Web Speech
  STT + Groq streaming LLM + edge-tts streaming TTS, no external STT/TTS keys;
  binary-audio Whisper fallback (`services/stt.py`).
- **Resume parsing (done):** PyMuPDF (PDF) + `python-docx` (DOCX) + TXT/Markdown →
  whole-document ATS scoring and rule-based structured extraction (`services/resume_parser.py`).

### DevOps / Hosting
- **Frontend:** Vercel (free Hobby) · **Backend:** Render/Railway (free) ·
  **DB:** Neon (free) · **Repo:** GitHub monorepo ·
  **CI:** GitHub Actions (`.github/workflows/frontend-ci.yml`, `backend-ci.yml`).

---

## 7. REPOSITORY LAYOUT (as built)

```
Career Guidance/
├── master_spec.md        <- THIS FILE (single source of truth)
├── AGENTS.md             <- conventions + commands + sync rule for agents
├── PROGRESS.md           <- running log (done / in-progress / next)
├── DECISIONS.md          <- engineering decisions log
├── README.md             <- quick start for humans
├── .env.example          <- every env var name (no secrets)
├── docs/
│   ├── ARCHITECTURE.md   ├── API.md   ├── DATABASE.md   ├── DEVELOPMENT.md
├── backend/
│   ├── app/
│   │   ├── main.py       # app entry, CORS, lifespan init_db, routers
│   │   ├── config.py     # pydantic-settings (env)
│   │   ├── db.py         # async engine/session + init_db (CREATE EXTENSION vector)
│   │   ├── db_models.py  # ORM: users, profiles, job_postings, roadmap_progress, interview_sessions
│   │   ├── deps.py       # get_current_user (JWT)
│   │   ├── models/       # Pydantic schemas (user, profile, recommendation, roadmap, resume, job, interview)
│   │   ├── routers/      # health, auth, profile, recommendations, roadmap, resume, jobs, interview
│   │   ├── services/     # auth_service, llm_client, embedding_service, skill_extraction,
│   │   │                 # recommendation_engine, roadmap_generator, resume_scorer, job_matcher, interview_service
│   │   └── data/         # skill_taxonomy.json (267 skills, 94 aliases, 11 categories),
│   │                     # role_requirements.json (56 roles),
│   │                     # learning_resources.json (139 skills → 278 resources).
│   │                     # NOTE: there is no seed job corpus — see §2.1.
│   ├── scripts/          # seed_db.py, create_indexes.py
│   ├── tests/            # test_health, test_cors, test_auth, test_profile,
│   │                     # test_recommendations, test_roadmap, test_resume, test_jobs, test_interview
│   └── requirements.txt
├── frontend/
│   ├── app/              # page (landing), about, login, signup, dashboard, onboarding,
│   │                     # recommendations, roadmap, resume, jobs, interview, layout, globals.css
│   │   └── api/          # auth proxy routes (login/register/logout/me) + [...path] catch-all proxy
│   ├── proxy.ts          # Next 16 route guard for authenticated pages (renamed from middleware)
│   ├── components/       # ui/, layout/, features/, onboarding/, motion/, auth/
│   ├── lib/              # api-client.ts (same-origin proxy), auth.tsx (AuthProvider), types.ts, utils.ts, proxy.ts (server helpers)
│   └── package.json
└── .github/workflows/    # frontend-ci.yml, backend-ci.yml
```

Where to start for each task: `AGENTS.md` §6 has a lookup table
(endpoint → `routers/<feature>.py`; logic → `services/`; data → `db_models.py` +
`docs/DATABASE.md`; page → `frontend/app/<route>/page.tsx`).

---

## 8. DATABASE SCHEMA

Full reference: **`docs/DATABASE.md`**. Summary:

- **users** — id (UUID), email (unique), name, password_hash (bcrypt), created_at/updated_at
- **profiles** — 1:1 with user. name, education_level, field_of_study,
  education_institution, graduation_year, skills (`[{name, proficiency}]`), interests,
  career_goal, resume_text, pinned_role, career_stage, years_of_experience,
  current_job_title, target_seniority, work_mode, employment_type, availability,
  projects (`[{name, description, link}]`), certifications, languages, links,
  normalized_skills, categories, resume_analysis (last resume report), timestamps
- **job_postings** — schema provisioned (`title, company, location, employment_type,
  description, required_skills, nice_to_have, url, source, benefits,
  **embedding vector(384)** with an **HNSW cosine index**). **Contains no rows** —
  no seed corpus exists; production job data is fetched live from external APIs and
  never written here (see §2.1 and `docs/DOC_ACCURACY_AUDIT.md`).
- **roadmap_progress** — (user_id, role_id) PK, completed (per-skill `"skill:<name>"` tokens; legacy stage titles accepted)
- **interview_sessions** — user_id, role_id, role_title, interview_type,
  status, transcript, report, started_at, completed_at

Rules: tables created via `create_all` at startup (alembic pending); seed via
`python -m scripts.seed_db`; HNSW index via `python -m scripts.create_indexes`;
tests run against a separate `margito_test` DB. Any schema change → update
`docs/DATABASE.md` + this section.

## 9. REST API

Full reference with request/response examples: **`docs/API.md`**. Summary:

| Method & path                          | Auth | Purpose |
|----------------------------------------|------|---------|
| GET `/health`, GET `/`                 | —    | liveness |
| POST `/auth/register` · `/auth/login`  | —    | create account / sign in → JWT |
| GET `/auth/me`                         | ✓    | current user |
| GET/PUT `/profiles/me`, POST `/profiles/` | ✓ | read/upsert profile |
| POST `/recommendations/`, GET `/recommendations/me` | ✓ | career matches |
| POST `/roadmap/`, GET `/roadmap/me`, PUT `/roadmap/me/progress` | ✓ | roadmap + progress |
| POST `/resume/analyze`, GET `/resume/me` | ✓ | ATS analysis (persisted) |
| POST `/jobs/live-search`, GET `/jobs/auto-fetch` | ✓ | job matching |
| POST `/interview/sessions`, `/sessions/{id}/answer`, `/sessions/{id}/complete`, GET `/sessions`, GET `/sessions/{id}` | ✓ | mock interview |

**Auth flow (frontend):** backend issues JWT (HS256, 7-day). The frontend stores it in an
**httpOnly** `margito_token` cookie (SameSite=Lax, `Secure` in production) set by Next.js
route handlers (`/api/auth/login|register` → set cookie; `/api/auth/logout` → clear). All browser
calls go through the Next.js proxy (`app/api/[...path]/route.ts`) which forwards
`Authorization: Bearer <cookie>`; the backend still validates the token on every request.
Protected pages redirect to `/login?next=…` via `proxy.ts` (Next 16 middleware convention) if no
cookie. Auth state is exposed to the UI via `lib/auth.tsx` (`AuthProvider` + `useAuth`), which
hydrates from `GET /api/auth/me`. (Implemented 2026-08-11.)

## 10. ALGORITHMS (rule-based cores — the LLM only polishes these)

- **Skill normalization** (`services/skill_extraction.py`): map free-text skills →
  canonical names via `data/skill_taxonomy.json`; infer category buckets.
- **Recommendations** (`recommendation_engine.py`): for each role in
  `role_requirements.json`, fit = (matched skill coverage × weight) + interest bonus;
  missing skills = required − matched. `enhance_recommendations()` rewrites each
  explanation via Groq when available.
- **Roadmap** (`roadmap_generator.py`): 4 stages (Foundations → Core Skills → Projects &
  Portfolio → Interview Prep); pick resources per skill from `learning_resources.json`
  (Google search URL fallback so roadmaps are never empty); percent = required skills
  covered / total required skills; progress persisted per user/role.
- **Resume scoring** (`resume_scorer.py`): 5 heuristics → sub-scores → weighted ATS
  score; suggestions from detected gaps; `enhance_suggestions()` upgrades wording via LLM.
- **Job matching** — `feature_engine.py` + `ranker.py` + `llm_reranker.py` +
  `recommender.py` (5 stages): (1) 31 features in 7 groups (skill 8, semantic 3,
  experience 4, preference 6, market 3, profile 4, structural 3); (2) transparent
  weighted LTR (skill 0.35 / preference 0.15 / semantic 0.12 / experience 0.10 /
  market 0.08 / profile 0.05 / structural 0.05) with **deterministic adaptive
  re-weighting** from profile completeness, renormalised to sum 1.0; (3) MMR
  diversity, `0.6·relevance − 0.4·max_sim`; (4) optional Cohere rerank
  (`0.6·LTR + 0.4·Cohere`) + LLM re-ranking (`0.7·LLM + 0.3·Cohere` tie-break);
  (5) rule-based enrichment that **never alters scores**. Live jobs come from
  `job_api_manager.py` (7-provider cascade). `job_matcher.py` additionally provides
  a pgvector `<=>` cosine path with keyword-overlap fallback (dormant — no rows).
- **Interview** (`interview_service.py`): a **conversational agent** — each turn generated
  by the LLM from the live transcript + candidate context (`build_candidate_context`:
  skills, interests, career goal, resume text); dynamic follow-ups, probe heuristics, and
  an agent-decided ending with a `SOFT_MAX_QUESTIONS = 25` cap; rule-based per-role banks +
  follow-up heuristics when the LLM is unavailable. Report = transcript analysis (LLM)
  else heuristics (length, keyword coverage, structure cues, filler rate), producing
  summary/overall score/verdict/competencies/question breakdown/strengths/gaps/suggestions.

## 11. AUTH & SECURITY MODEL

- bcrypt password hashing; JWT HS256 signed with `SECRET_KEY`; 7-day expiry; `sub`=user id.
- `deps.get_current_user` re-loads the user row on every request (401 on any failure).
- Cookie is httpOnly + SameSite=Lax; add `Secure` in production.
- CORS restricted to `FRONTEND_URL` + localhost:3000 with `allow_credentials=True`.
- All inputs validated by Pydantic (e.g., password ≥8 chars with letters+digits;
  skills 1–5 proficiency). Details in `docs/ARCHITECTURE.md` §5.

## 12. CREDENTIALS CHECKLIST

Required for local dev (all in `backend/.env`):
- `DATABASE_URL` — Neon Postgres connection string (sslmode=require)
- `SECRET_KEY` — long random string for JWT signing

Optional (features degrade gracefully without):
- `GROQ_API_KEY` — unlocks AI-written explanations, resume suggestions, interview
  questions/reports. Rule-based fallbacks keep everything working without it.

Frontend env (`.env.local`): none required in dev (same-origin proxy). `.env.example`
at repo root lists every name — add new vars there, never commit real values.

## 13. DEPLOYMENT & HOSTING (planned)

- **Frontend → Vercel** (free Hobby): build `frontend/`, set env for backend URL.
- **Backend → Render or Railway** (free): run `uvicorn app.main:app` from `backend/`.
- **DB → Neon** (already hosted). **Domain/CI:** GitHub Actions runs lint + tests.
- Before any deploy: `npm run build` + `npm run lint` must pass; backend tests green.

## 14. BUILD ORDER & ACCEPTANCE

Phases completed: **P1 bootstrap → P2 backend features → P3 Postgres/pgvector + auth →
P4 frontend UI shell → P5 auth wiring → P6 API wiring → P7 interview UX → P8 onboarding gate +
wizard → P9 resume parsing**. Status:

1. **P5 Frontend auth wiring — DONE (2026-08-11)** — `/api/auth/*` proxy + httpOnly cookie,
   `proxy.ts` route guard, `AuthProvider`, login/signup pages. ✓ acceptance: signup→login→protected
   page flow works (protected pages redirect to `/login` when no cookie).
2. **P6 Wire pages to API — DONE (2026-08-14)** — dashboard, recommendations, roadmap (progress
   checkboxes), resume analyzer, jobs, interview pages all pull the authenticated user's *saved*
   data via `lib/api-client.ts` (profiles `/me`, resume `/me`, roadmap progress PUT).
3. **P7 Interview UX — DONE (2026-08-15/16)** — backend is a conversational AI agent (transcript +
   profile/resume-grounded, dynamic follow-ups, agent-decided end); frontend has Web Speech
   voice input (mic + auto-submit), `speechSynthesis` agent voice (on/off), text fallback, and
   an in-depth report page. **Real-time streaming voice (2026-08-16):** the hands-free mode is
   now a Vapi-style full-duplex conversation (streaming Web Speech STT → streaming Groq LLM →
   streaming edge-tts audio, real barge-in); 29 backend tests green.
4. **P8 Onboarding as hard gate + industry-level wizard — DONE (2026-08-15)** — all features
   locked until a profile exists (logo + `/` included); the wizard is an 8-step industry-level
   flow collecting the analysis-grade profile (backend + frontend shipped, migration script
   added, 17 backend tests green).
5. **P9 Resume parsing — DONE (2026-08-16)** — `POST /resume/upload` parses PDF/DOCX/TXT/MD
   (PyMuPDF + python-docx), scores the whole document, and extracts structured profile data;
   onboarding step 6 uploads → live ATS preview → one-click fill (or paste/skip); resume page
   also supports file upload. Backend suite 29/29 green; frontend build green
   (lint has ~20 pre-existing errors in unrelated files — see PROGRESS.md).
6. **P10 Hardening** — resume builder from profile (emit ATS-ready PDF), alembic, deploy to
   Vercel/Render, end-to-end acceptance pass.

## 15. DOCUMENT INDEX

| Doc | Contents |
|-----|----------|
| `docs/RESEARCH_PAPER.md` | **Research dossier for the project paper** — abstract, RQs, contributions, methodology, system design, every algorithm + weight (verified), knowledge graph, evaluation protocol (§9 tables are empty on purpose), limitations, ethics, future work |
| `docs/DOC_ACCURACY_AUDIT.md` | **Read before any viva** — doc claims that are false vs. the code, plus 12 logged code defects with viva-ready answers |
| `AGENTS.md` | Commands, conventions, sync rule, "where to look" table |
| `docs/ARCHITECTURE.md` | System design, service map, resilience model, security |
| `docs/API.md` | Full endpoint reference with request/response JSON |
| `docs/DATABASE.md` | Schema, pgvector, seeding, test DB policy |
| `docs/DEVELOPMENT.md` | Setup, run, test, build, troubleshooting |
| `DECISIONS.md` | Every real decision + rationale |
| `PROGRESS.md` | Done / in-progress / next — updated continuously |
