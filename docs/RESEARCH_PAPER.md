# Margito — AI-Powered Career Guidance & Job Readiness System

**A Design-Science Research Paper (source document for AI-assisted expansion)**

> **What this file is.** This is a *source-of-truth research dossier* written from the
> actual implementation. Every technical claim below was verified against the source
> code. An AI can expand this into a formatted paper without inventing facts.
>
> **Two rules for whoever expands this into a paper:**
> 1. §9 (Evaluation) contains a **protocol and empty result tables**. You MUST fill
>    these with real measured data before submission. Never invent numbers.
> 2. §10 (Limitations & known defects) is deliberately candid. Do **not** delete it —
>    examiners reward a student who knows their own system's weaknesses.
>
> **Status of every number:** anything with a `file:line` reference is *verified*.
> Anything marked `TODO — measure` is *not yet measured*.

---

## Abstract

Career-decision support for students and early-career professionals is fragmented
across single-purpose tools: job boards return listings without personalisation,
ATS scanners return an unexplained score, and career-guidance platforms stop at
"which career suits you" without supporting the actual work of becoming employable
in that career. This paper presents **Margito**, a web application that treats career
development as a single connected pipeline rather than a set of disconnected
utilities — profile capture, career-role recommendation, a sequenced learning
roadmap, resume optimisation, live job matching, and a conversational mock interview
with an automated performance report.

Margito's contribution is architectural and methodological rather than a new
learning model. We contribute (a) a **closed-loop decision system** in which the
output of each stage is the input to the next, so a single profile change propagates
to every downstream recommendation; (b) a **31-feature, 7-group learning-to-rank job
matcher** with rule-based adaptive re-weighting, Maximal Marginal Relevance
diversity re-ranking, and optional neural/LLM re-ranking; (c) an **explainable ATS
scorer** exposing five weighted sub-scores rather than a single opaque number; and
(d) a **conversational interview agent** that grounds every follow-up question in
the live transcript and the candidate's own saved profile and resume, rather than
walking a fixed question list.

A defining engineering constraint is that the system runs entirely on free-tier
infrastructure and **degrades gracefully**: every LLM-dependent capability has a
deterministic rule-based fallback, and every external API dependency has a fallback
provider. We describe the evaluation protocol for measuring recommendation
relevance, ATS-score validity, interview-report consistency, and end-to-end latency,
and we report the system's limitations honestly, including two latent defects we
identified and characterise.

**Keywords:** career recommender system, learning to rank, Maximal Marginal
Relevance, applicant tracking systems, conversational agents, retrieval-augmented
generation, explainable scoring, graceful degradation, free-tier architecture.

---

## 1. Introduction

### 1.1 Problem statement

A student deciding "what should I become?" faces three structurally different
problems that existing tools treat as independent:

1. **Direction uncertainty** — which career roles are realistic given my current
   skills, education and interests?
2. **Preparation uncertainty** — what exactly should I learn, in what order, and
   from which trustworthy sources?
3. **Conversion uncertainty** — does my resume survive an ATS filter, and can I
   answer "tell me about yourself" convincingly?

Existing tools address these separately. A job board (LinkedIn, Naukri, Internshala)
answers none of them; it presents listings. An ATS scanner (JobScan, Resume Worded)
answers only the third and returns a number whose derivation the user cannot
inspect. A career quiz answers only the first. The learner is expected to
manually transfer information between tools — copy skills into a quiz, copy the
quiz result into a search, copy the resume into a scanner — and nothing guarantees
that the copies stay consistent when the profile changes.

### 1.2 Consequences of fragmentation

We identify four concrete failure modes that motivate an integrated system:

- **F1 — Profile drift.** The learner's real capability state changes (a new
  project, a new certification), but recommendations derived from an earlier
  snapshot do not update, so advice becomes actively misleading.
- **F2 — Unactionable scoring.** A single ATS number with no sub-scores gives the
  learner no way to decide *which* revision to make first.
- **F3 — Non-durable practice.** Mock-interview products that replay a static
  question list cannot adapt to what the candidate actually said, so a candidate can
  memorise the sequence without improving.
- **F4 — Advice–opportunity disconnect.** A roadmap can name skills to learn
  without ever showing which currently-available jobs those skills unlock.

### 1.3 Research questions

| ID | Research question |
|----|-------------------|
| **RQ1** | Does an integrated profile → recommendation → preparation → conversion pipeline produce career advice of higher perceived relevance than isolated single-purpose tools? |
| **RQ2** | Can a 31-feature learning-to-rank scorer with adaptive rule-based re-weighting rank live job postings more accurately than naive keyword overlap, and does MMR diversity re-ranking measurably improve result-set coverage? |
| **RQ3** | Does decomposing ATS scoring into five weighted sub-scores improve a candidate's ability to produce a higher-scoring revision, compared with a single opaque score? |
| **RQ4** | Can an LLM-grounded conversational agent produce a mock-interview report that is judged more useful than a fixed-question-bank report? |
| **RQ5** | What functional capability is retained under total loss of external AI services (LLM keys revoked), using deterministic fallbacks? |

### 1.4 Contributions

| # | Contribution | Where |
|---|--------------|-------|
| C1 | Closed-loop six-stage career-readiness pipeline with a single canonical profile as the source of truth for every downstream stage | §4 |
| C2 | 31-feature, 7-group learning-to-rank job matcher with deterministic adaptive re-weighting (no training data required) and MMR diversity re-ranking | §6.2 |
| C3 | Curated skill knowledge graph — 267 skills, 94 aliases, 11 categories, 258 directed edges — enabling category, relatedness and prerequisite reasoning over skills | §5 |
| C4 | Explainable five-sub-score ATS scorer with two weight regimes and a deterministic suggestion generator | §6.3 |
| C5 | Profile- and transcript-grounded conversational interview agent with backend-arbitrated termination and a quantitative heuristic fallback rubric | §6.4 |
| C6 | Full-duplex streaming voice interview (Web Speech STT → streaming LLM → streaming TTS) with barge-in, on free tiers, no paid voice API | §6.5 |
| C7 | Seven-provider cascading job-API fallback chain with per-provider health, quota and rate-limit tracking, plus INR localisation | §6.6 |
| C8 | Systematic characterisation of graceful degradation across five capability tiers, and honest reporting of two latent defects | §8, §10 |
| C9 | Evaluation protocol (9 instrumented measures) designed for a zero-budget minor-project setting | §9 |

---

## 2. Related work and positioning

We position Margito against four research traditions. *(A full literature review with
citations is left for the paper author to expand from §2.1–2.4; the framing below is
defensible and specific.)*

### 2.1 Recommender systems

The classical formulation is Top-*N* recommendation over an interaction matrix
(user × item implicit ratings). Career-guidance recommenders in the literature
typically invert this: items are *occupations*, users are sparse, and interactions
are almost entirely absent at cold start. Approaches cluster into three groups:

- **Content-based** — match a user's stated skills against occupation skill vectors.
  Simple and cold-start friendly, but limited to what the user can self-report.
- **Collaborative filtering** — unusable here: new users have zero interaction
  history.
- **Hybrid / knowledge-graph** — propagate similarity over a skill graph so that
  possession of *React* implies partial credit for *Next.js*.

Margito adopts the **content-based + knowledge-graph hybrid** position (§5, §6.2),
which is appropriate for a zero-history cold-start setting and requires no training
data — a decisive constraint under a zero-budget mandate (§4.4).

### 2.2 Learning to rank and re-ranking

Learning-to-rank (LTR) optimises an ordering rather than an absolute score. Because
our system has **no click or apply labels** (privacy-preserving by design — see
§11.2), we cannot train a supervised ranker. We therefore implement an **unsupervised,
rule-based LTR**: a transparent weighted sum over hand-designed feature groups, with
weights that adapt deterministically to profile characteristics (§6.2.3). This is
weaker than a trained model but is fully auditable and explainable, which for a
career-decision tool is arguably a feature: the system can always say *why* a job
ranked where it did.

We additionally implement **Maximal Marginal Relevance** (Carbonell & Goldstein,
1998) to trade relevance against intra-list diversity, and an optional **cross-encoder
re-ranking** stage (Cohere `rerank-english-v3.0`) and **LLM re-ranking** stage (§6.2.5).

### 2.3 Applicant Tracking Systems

Commercial ATS scanners (JobScan, Resume Worded, Kickresume) are closed-source and
opaque by design — the score is the product. Academic work on resume screening
focuses on **bias detection** in learned rankers (e.g. Raghavan et al., 2020, on
gender bias in hiring pipelines) and on **skill extraction from résumés** via NER
and taxonomy mapping. Margito contributes an *explainable, auditable, open* scorer:
five disclosed sub-scores with published weights, which is more useful for learning
than a single opaque number, and a rule-based extractor that is fully deterministic.

### 2.4 Conversational agents in assessment

LLM-based interview practice is a young area. Existing systems are predominantly
(a) static question banks with resume-parsing, or (b) fully open-ended chat agents.
Static banks fail because a candidate can memorise the sequence without improving
(F3). Fully open-ended chat loses the *structure* an interviewer needs. Margito takes
a middle position: **every turn is generated from the live transcript** (so it
cannot be memorised) but constrained by a **3-phase interview arc** (welcome →
exploration → wrap-up) so it retains interview structure. Crucially, the **backend
arbitrates termination** rather than trusting the model (§6.4.3) — a reliability
measure with no direct equivalent in the commercial products.

### 2.5 Positioning summary

| Existing class | Direction finding | Skill gap | Roadmap | ATS score | Mock interview | Job match |
|---|---|---|---|---|---|---|
| Job boards (LinkedIn/Naukri/Internshala) | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ listings, no personalisation |
| ATS scanners (JobScan) | ✗ | ✗ | ✗ | ✓ opaque | ✗ | ✗ |
| Career quizzes | ✓ | partial | partial | ✗ | ✗ | ✗ |
| **Margito** | ✓ | ✓ | ✓ | ✓ explainable | ✓ adaptive | ✓ personalised + diverse |

The gap Margito occupies is the **closed loop**: none of the above connects the
profile to the roadmap to the resume to the job list to the interview.

---

## 3. System architecture

### 3.1 Layered architecture

```
┌──────────────────────────────────────────────────────────────────────┐
│ PRESENTATION  Next.js 16 (App Router) + React + Tailwind v4         │
│   Landing · Onboarding wizard (8 steps) · Dashboard ·                │
│   Recommendations · Roadmap · Resume · Jobs · Interview              │
│   State: React context (AuthProvider) — no external state library    │
├──────────────────────────────────────────────────────────────────────┤
│ BFF / API PROXY   Next.js route handlers (/api/auth/*, /api/[...path])│
│   httpOnly cookie (margito_token, SameSite=Lax, Secure in prod)      │
│   Forwards Authorization: Bearer <token> to backend                  │
├──────────────────────────────────────────────────────────────────────┤
│ APPLICATION  FastAPI 0.141 (Python 3.11, async)                      │
│   Routers: auth · profile · recommendations · roadmap · resume ·     │
│            jobs · interview · content · dashboard · health           │
│   WebSocket: /interview/sessions/{id}/ws  (full-duplex voice)        │
├──────────────────────────────────────────────────────────────────────┤
│ DOMAIN SERVICES  (pure Python + JSON data assets)                    │
│   skill_graph · skill_extraction · recommendation_engine            │
│   feature_engine · ranker · llm_reranker · recommender · job_fetcher │
│   job_api_manager · job_matcher · resume_scorer · resume_parser      │
│   roadmap_generator · interview_service · embedding_service          │
│   llm_client · stt · tts · auth_service · profile_text               │
├──────────────────────────────────────────────────────────────────────┤
│ PERSISTENCE  PostgreSQL 17 + pgvector (Neon) via async SQLAlchemy 2  │
│   users · profiles · job_postings · roadmap_progress ·               │
│   interview_sessions · saved_jobs                                    │
│   embedding: vector(384) + HNSW cosine index                        │
├──────────────────────────────────────────────────────────────────────┤
│ EXTERNAL SERVICES  (all optional; every one has a fallback)         │
│   Groq LLM · Google Gemini LLM · Cohere Rerank · edge-tts ·          │
│   Groq Whisper STT · JSearch · Jooble · Adzuna · SerpAPI ·           │
│   ScrapeDo · Remotive · Arbeitnow                                    │
└──────────────────────────────────────────────────────────────────────┘
```

### 3.2 Technology stack (verified against `requirements.txt` / `package.json`)

**Backend** — Python 3.11+, FastAPI 0.141.1, Uvicorn 0.35.0, SQLAlchemy 2.0.41
(async) + asyncpg 0.31.0, pgvector 0.3.6, Pydantic ≥2.11.7, python-jose 3.5.0
(HS256 JWT), bcrypt 5.0.0, httpx 0.28.1, PyMuPDF 1.28.2, python-docx 1.2.0,
reportlab ≥4.0, edge-tts ≥6.1.9, numpy ≥1.26.0, scikit-learn ≥1.3.2, pytest.

**Frontend** — Next.js 16.3.0 (App Router, Turbopack), React, TypeScript 5.9
(strict), Tailwind CSS v4 (CSS-first `@theme`; no `tailwind.config.js`),
framer-motion, lucide-react, class-variance-authority + tailwind-merge.

**Database** — PostgreSQL 17 with the `vector` extension on Neon (free tier).
Single relational store; no separate vector database.

**Hosting** — Vercel Hobby (frontend), Render free web service (backend),
Neon (database), GitHub Actions CI. Total infrastructure cost: **$0**.

> ⚠ **Correction of a common misconception.** Earlier project documents stated the
> embedding model is `all-MiniLM-L6-v2`. **This is not true of the current
> implementation.** `backend/requirements.txt` contains no `sentence-transformers`
> and no `torch`. The actual embedding function is scikit-learn's
> `HashingVectorizer` (§6.1). The paper must describe the implemented system.

### 3.3 Repository layout

```
Career Guidance/
├── master_spec.md              single source of truth (status, stack, features)
├── AGENTS.md                   agent conventions + commands + doc-sync rule
├── PROGRESS.md                 chronological development log
├── DECISIONS.md                300-line engineering decision log w/ rationale
├── DEPLOY.md                   deployment guide (Vercel + Render + Neon)
├── README.md                   human quick-start
├── docs/
│   ├── RESEARCH_PAPER.md       ← this file
│   ├── ARCHITECTURE.md         service map, resilience model, security
│   ├── API.md                  every endpoint w/ request+response JSON
│   ├── DATABASE.md             schema, pgvector, seeding
│   └── DEVELOPMENT.md          setup, run, test, build, troubleshooting
├── backend/
│   ├── app/
│   │   ├── main.py             app entry, CORS, lifespan init_db, routers
│   │   ├── config.py           pydantic-settings (all env vars)
│   │   ├── db.py               async engine/session, init_db, migrations
│   │   ├── db_models.py        ORM: 6 tables
│   │   ├── deps.py             get_current_user (JWT dependency)
│   │   ├── models/             Pydantic v2 schemas per feature
│   │   ├── routers/            10 routers
│   │   ├── services/           18 domain services
│   │   └── data/               skill_taxonomy · role_requirements ·
│   │                           learning_resources  (3 curated JSON assets)
│   ├── scripts/                seed_db.py · create_indexes.py ·
│   │                           migrate_profile_fields.py
│   └── tests/                  10 test modules, 29 test functions
├── frontend/
│   ├── app/                    14 routes + api proxy routes
│   ├── proxy.ts                Next 16 route guard (auth)
│   ├── components/             ui/ · layout/ · features/ · onboarding/ ·
│   │                           motion/ · auth/
│   └── lib/                    api-client.ts · auth.tsx · types.ts · utils.ts
└── .github/workflows/          frontend-ci.yml · backend-ci.yml
```

### 3.4 Security model

- **Password storage** — bcrypt (adaptive, salted) via `bcrypt` 5.0.0.
- **Sessions** — JWT HS256 signed with `SECRET_KEY`, `sub` = user UUID,
  7-day expiry, issued by `/auth/login|register`.
- **Per-request validation** — `deps.get_current_user` decodes the token *and*
  re-loads the user row from the database on every request; any failure → `401`.
  This means a deleted or deactivated user loses access immediately, rather than
  remaining valid until token expiry.
- **Token transport** — the token is set as an **httpOnly** cookie
  (`margito_token`, `SameSite=Lax`, `Secure` in production) by a Next.js route
  handler, so it is **not readable by client-side JavaScript** and is therefore
  not exposed to XSS exfiltration. The Next.js BFF proxy forwards it as a
  `Bearer` header; the backend still validates it independently.
- **CORS** — restricted to `FRONTEND_URL` + `http://localhost:3000`,
  with `allow_credentials=True` (no wildcard origin).
- **Input validation** — every request body is a Pydantic v2 model. Constraints
  include password ≥8 chars with letters + digits, proficiency ∈ 1–5,
  interview answer 1–4000 chars.
- **Route protection** — `frontend/proxy.ts` redirects unauthenticated page visits
  to `/login?next=…`; onboarding is a hard gate, so feature routes and even `/`
  are unreachable until a profile exists.
- **File upload limits** — resume upload is capped at 5 MB, with an extension
  allow-list (`.pdf`, `.docx`, `.txt`, `.md`) and a minimum readable-text check.

---

## 4. Methodology

### 4.1 Research paradigm

This is a **design-science** study (in the sense of Peffers et al., 2007): the
research problem is "how should an integrated career-guidance system be constructed
so that its advice is personalised, explainable and continuously consistent with
the learner's actual state?" The artefact is the Margito application. Evaluation is
by **quantitative instrumentation** (§9) plus a **comparative user study** against
single-purpose tools.

Design-science was chosen over an experimental-psychology paradigm because the
unit of contribution is an artefact, and because a minor-project budget of $0 makes
a large controlled study infeasible; our evaluation therefore combines automated
instrumentation (cheap, repeatable, n = large via API) with a modest human study
(n = 15–30, described in §9.5).

### 4.2 Design requirements

Derived from the failure modes F1–F4 in §1.2:

| ID | Requirement | Verification |
|----|-------------|--------------|
| R1 | Single canonical profile drives every recommendation; a profile edit regenerates downstream advice | §6.1.3, §9.4 |
| R2 | Every score exposed to the user must be decomposable into disclosed components | §6.3 |
| R3 | The system must function with **zero** external AI services available | §8 |
| R4 | Interview questions must not be memorisable ⇒ derived from the live transcript | §6.4 |
| R5 | Infrastructure cost must be $0 | §3.2 |
| R6 | Job results must not be dominated by near-duplicate postings | §6.2.4 |
| R7 | Localisation: salaries presented in INR with Indian digit grouping | §6.6.2 |

### 4.3 Development process

Nine sequential phases, each with an explicit acceptance criterion, recorded in
`PROGRESS.md`:

P1 bootstrap → P2 backend features (rule-based cores first) → P3 PostgreSQL + pgvector
+ auth → P4 frontend UI shell → P5 auth wiring → P6 API wiring → P7 interview UX →
P8 onboarding hard gate + 8-step wizard → P9 resume parsing → P10 hardening.

**A deliberate ordering decision** (`DECISIONS.md`): every domain service was first
implemented as a *deterministic rule-based core*, with the LLM added afterwards as
an *enhancement pass*. This ordering is why requirement R3 is achievable at all —
the fallback path is not a degraded afterthought but the primary implementation.

### 4.4 Constraints

| Constraint | Consequence for design |
|------------|------------------------|
| **$0 budget** | No paid LLM/embedding/voice API. Forced: Groq free tier, browser-native Web Speech STT, edge-tts (free TTS), local hashing embeddings. Also forced: **no supervised training data** ⇒ unsupervised LTR (§6.2). |
| **No user interaction labels** | Cannot train a ranker or calibrate ATS scores against recruiter behaviour ⇒ transparent hand-designed weights instead. |
| **Free-tier rate limits** (JSearch 500/mo, Adzuna 250/mo, SerpAPI 100/mo) | Forced: multi-provider cascade (§6.6.1) + LLM-generated narrow queries to cut API calls (§6.6.3). |
| **Single developer** | Forced: JSON data assets over a CMS; no manual DB seeding pipeline (§4.5). |

### 4.5 A note on the dataset

The system is often described as shipping "100 seeded job postings". **This is not
true of the current code.** There is no `seed_job_postings.json`, and
`scripts/seed_db.py` performs only schema creation + a column migration — no job
rows are inserted anywhere in the codebase. The `job_postings` table is therefore
**empty**, and the pgvector retrieval path (`job_matcher.py`) is implemented and
indexed but **dormant** in production; job data is fetched live from external APIs
at request time (§6.6). The paper must describe the system as it is. See §10.1.

---

## 5. The skill knowledge graph

`backend/app/services/skill_graph.py` + `backend/app/data/skill_taxonomy.json`

### 5.1 Graph construction

| Quantity | Verified value |
|----------|----------------|
| Categories | **11** |
| Skill nodes (canonical) | **267** (265 after the `len ≥ 2` filter drops `C` and `R`) |
| Aliases | **94**, all resolving inside the canonical set |
| Related edges (undirected pairs, listed) | 104 declared → **90** retained → **180** stored (symmetric) |
| Prerequisite edges (directed) | 83 declared → **78** retained |
| **Total stored edges** | **258** (forward) + 258 (reverse index) |

Category breakdown: Programming Fundamentals 28 · Web Development 31 · Data & AI 45 ·
Cloud & DevOps 30 · Cybersecurity 20 · Mobile & Emerging Tech 19 · Product & Design 18 ·
Business & Analytics 25 · Marketing & Growth 19 · Finance & Accounting 18 ·
Healthcare & Life Sciences 14.

### 5.2 Node normalisation

`normalize(skill)` → `s = skill.strip().lower()`, then `aliases.get(s, s)`.
Category lookup is a direct dict hit. Alias examples: `js→JavaScript`,
`reactjs→React`, `cpp→C++`, `restful→REST API`, `postgres→SQL`, `ml→Machine Learning`,
`nlp→Natural Language Processing`, `tf→TensorFlow`, `tailwindcss→Tailwind CSS`.

### 5.3 Skill importance — a graph-centrality hybrid

```
base          = demand_base.get(skill, 0.3)              # 108-entry hand-curated table
related_count = |edges[skill]              ∩ type="related"|
prereq_count  = |reverse_edges[skill]      ∩ type="prerequisite"|
cluster_size  = |skills in the skill's category|

connectivity = min(1.0, related_count × 0.08 + prereq_count × 0.12)
centrality   = 1.0 − (cluster_size / 50.0)

importance   = min(1.0, base × 0.60 + connectivity × 0.25 + centrality × 0.15)
```
*(verified: `skill_graph.py:281–324`)*

**Interpretation.** `importance` answers "how much does possessing this skill
matter?", blending *market demand* (`base`) with *structural position in the skill
graph* (`connectivity`, `centrality`). A skill that is both widely demanded and
sits at the hub of many related/prerequisite relationships (e.g. **Python**, base
1.0) scores highest; a peripheral, low-demand skill (e.g. **Solidity**, base 0.25)
scores lowest. This is a cheap, explainable substitute for learned skill embeddings
and requires no training data.

### 5.4 Graph queries

- `related_skills(skill, max_hops=2)` — breadth-first; accumulates
  `acc_weight × edge_weight`; returns neighbours sorted by **descending accumulated
  weight**. `max_hops=1` is used by the job matcher.
- `prerequisite_chain(skill)` — follows only the **first** prerequisite edge per
  hop, cycle-guarded. Used to reward candidates who already hold a job skill's
  prerequisites.

---

## 6. System components and algorithms

All formulas and constants in this section are **verified against source**, with
file:line references.

### 6.1 Text representation and embeddings

#### 6.1.1 The embedding function (important correction)

`backend/app/services/embedding_service.py`

```python
HashingVectorizer(
    n_features=384,          # fixed dimensionality → pgvector vector(384)
    alternate_sign=False,    # non-negative components
    norm="l2",               # L2-normalised → cosine similarity == dot product
    ngram_range=(1, 2),      # word unigrams AND bigrams
    analyzer="word",
)
```

This is the **hashing trick** (Weinberger et al., 2009): tokens are hashed into a
fixed 384-dimensional space, so **no vocabulary fitting, no model download, no
cold start**, and the embedding dimension is constant regardless of corpus. On
failure it returns `None`, which triggers keyword fallbacks in every caller.

> **Honest characterisation for the paper.** This is a *lexical* representation, not
> a neural one. It captures surface word overlap (and word-order pairs), so
> "React" and "ReactJS" are only similar if they share hashed tokens. It does **not**
> capture synonymy or distributional semantics — for instance "Kotlin" and "JVM
> Android" will not be similar despite being closely related. The project's
> knowledge graph (§5) exists partly to compensate for this. A transformer encoder
> (e.g. MiniLM) would improve semantic recall; this is listed in §11.1.

#### 6.1.2 Profile text composition

The user's embedding input concatenates skills, interests, career goal, education
field and current role. In the job matcher specifically
(`feature_engine.py:432`), the first **20** skills are used:

```
"{skills[:20]}. Interests: {interests[:10]}. Goal: {goal}. Education: {field}. Role: {title}"
```

Job text is `title + description + required_skills + nice_to_have`.

#### 6.1.3 Taxonomy-based skill normalisation

`skill_extraction.py` resolves free-text input to canonical skills through a
**four-stage cascade**:

| Stage | Rule |
|-------|------|
| 1. Exact canonical | case-insensitive exact match after `.strip()` |
| 2. Alias lookup | resolve alias → canonical; if the target is unknown, keep the alias and assign **no category** |
| 3. Substring | bidirectional containment (`k in key or key in k`); tie-break to the **shortest** canonical key (so `"react"` → `React`, not `React Router`) |
| 4. Fallback | `raw.strip().title()`, no category |

Output preserves first-occurrence order and returns a **sorted** category list.
This is stored on the profile as `normalized_skills` + `categories` and is what
downstream scoring consumes.

### 6.2 Job matching — the 5-stage ranking pipeline

`recommender.py` orchestrates: **feature extraction → LTR scoring → MMR diversity →
neural/LLM re-ranking → output assembly.**

> **Architectural note.** In production the pipeline operates over jobs fetched
> **live** from external APIs (§6.6), not over database rows. See §4.5 and §10.1.

#### 6.2.1 Stage 1 — 31 features in 7 groups

Tokenisation (`feature_engine.py:40`): `re.findall(r"[a-z0-9+#]+", text.lower())`,
then remove ~100 stop-words, then drop tokens of length ≤ 1. The `[+#]` class means
`c++` survives tokenisation.

| Group | n | Features |
|-------|---|----------|
| **Skill** | 8 | exact match, category match, related match, coverage, importance-weighted, trajectory bonus, skill diversity, prerequisite satisfaction |
| **Semantic** | 3 | cosine similarity, keyword (unigram Jaccard) overlap, bigram overlap |
| **Experience** | 4 | seniority gap, title similarity, years fit, readiness |
| **Preference** | 6 | work-mode fit, employment-type fit, location proximity, salary fit, career-stage fit, field alignment |
| **Market** | 3 | freshness, source reliability, benefits count |
| **Profile** | 4 | skill-count signal, interest signal, goal signal, experience maturity |
| **Structural** | 3 | description quality, skills listed, title-keyword match |

Selected exact constants: exact-match uses exponent **0.55**; related-skill edge
credit is a flat **0.9** at `max_hops=1`; skill diversity divides by **5.0**;
seniority gap divides by **5.0**; years-fit uses slope **0.15**, floor **0.3**,
divisors **7.0** (senior roles) / **5.0**; readiness = `0.5·seniority_fit + 0.3·years_fit
+ 0.2·title_sim`; freshness decays over **30 days** with floor **0.1**; source
reliability defaults **0.65**; benefits saturate at **5**; description quality
targets **500** characters; skills-listed saturates at **8**; title-keyword
multiplier **2**.

Notable constants: `f_title_similarity` returns a hard-coded **0.3** when the user
has no current job title; `f_field_alignment` uses multiplier **3**, so an empty
field of study yields 0.9 (a deliberate neutrality default rather than a penalty).

#### 6.2.2 Stage 2 — Learning-to-rank with disclosed weights

**Group weights** (`ranker.py:20`):

| skill | preference | semantic | experience | market | profile | structural |
|---|---|---|---|---|---|---|
| **0.35** | 0.15 | 0.12 | 0.10 | 0.08 | 0.05 | 0.05 |

Each group score is a **renormalised weighted mean** of its sub-features (weights
within each group sum to 1.0), e.g. for the semantic group:
`f_cosine_similarity 0.45`, `f_keyword_overlap 0.30`, `f_bigram_overlap 0.25`.

**Final score:**
```
score = Σ_group ( group_score × adaptive_weight[group] ) × 100
final = round(min(99.0, max(1.0, score)), 1)        # deliberately never 0 or 100
```

#### 6.2.3 Adaptive re-weighting (unsupervised)

`_adaptive_weights(profile)` (`ranker.py:64–100`) shifts group weights from the
defaults according to profile completeness, then **renormalises to sum to exactly
1.0**. It is deterministic, stateless, recomputed per call, and requires no
training data.

| Condition | Adjustment | Rationale |
|-----------|-----------|-----------|
| `len(skills) < 3` | semantic **+0.08**, skill −0.05, profile −0.03 | thin skill evidence ⇒ trust text similarity more than exact overlap |
| `len(skills) > 10` | skill **+0.05**, semantic −0.03, structural −0.02 | strong skill evidence ⇒ trust explicit overlap |
| `len(interests) > 3` | profile **+0.03**, market −0.03 | rich interest data is informative |
| `len(career_goal) > 20` chars | semantic **+0.03**, structural −0.03 | an articulated goal carries semantic signal |
| `years_of_experience > 5` | experience **+0.04**, market −0.02, profile −0.02 | seniority dominates fit |
| `years_of_experience == 0` | skill **+0.03**, experience −0.03 | entry-level ⇒ raw skills matter more |

This is the mechanism by which R1 is satisfied: a richer profile automatically
changes how much each kind of evidence is trusted.

#### 6.2.4 Stage 3 — Maximal Marginal Relevance

```
MMR(j) = λ · relevance(j) − (1 − λ) · max_{s ∈ Selected} sim(j, s)
λ = 0.6,  i.e.  MMR(j) = 0.6·relevance(j) − 0.4·max_sim(j)

sim(j,s) = 0.7 · skill_jaccard(j,s) + 0.3 · title_sim(j,s)
title_sim = 1.0 (identical) | 0.5 (first 5 chars equal) | 0.0
```
Selection is greedy; the top-ranked job seeds the set; complexity **O(k²·m)**.

**Purpose (R6):** without MMR, the top results are dominated by near-identical
postings from the same company. MMR trades a little relevance for coverage of
distinct skill-sets.

> ⚠ **Known defect.** `ranker.py:128` reads the relevance term from the key
> `_match_score`, but the value is written by `recommender.py:42` under the key
> `match_score`. The relevance term therefore evaluates to `0.0` for every
> candidate, reducing the objective to `−0.4·max_sim` — a pure diversity sort.
> The seed item is still the top-ranked job, so ordering degrades gracefully, but
> relevance is not genuinely traded off. Fully characterised in §10.2.

#### 6.2.5 Stage 4 — Neural and LLM re-ranking

**Cohere cross-encoder** (optional; guard: no key ⇒ skipped):
```
blended = 0.6 × match_score + 0.4 × (cohere_relevance × 100)
```
**LLM re-ranking** (batches of **10**, temperature 0.3, `max_tokens` 4000): the
model receives each job's score, matched/gap skills, group scores, location,
employment type and salary, and returns per-job `adjusted_score` (0–100),
`strengths`, `gaps`, `learning_path` and a prose `explanation`. When Cohere is also
present it acts as a tie-breaker: `0.7·LLM + 0.3·Cohere`.

**Rule-based fallback enrichment** (always available, no API): strengths are
triggered by thresholds (e.g. exact match ≥ 0.6 ⇒ "Strong skill coverage"),
gaps are generated from the first three missing skills (annotated with the
skill's category), and the explanation is templated on the exact-match score.
**This path never modifies `match_score`** — it only adds explanation, so it can
never make a ranking worse.

### 6.3 Resume ATS scoring — five explainable sub-scores

`resume_scorer.py`

| Sub-score | Formula | Saturates at |
|-----------|---------|--------------|
| Keyword match | `matched / top-40-frequency-keywords` (≥3-char tokens, stop-words removed) | 40 keywords |
| Formatting / parseability | `1.0 − 0.02 × (lines longer than 200 chars)`, floor 0.1; **flat 0.2 if the document has < 5 lines** | 25 long lines |
| Section completeness | `present_sections / 5` (experience, education, skills, projects, summary) | 5 sections |
| Action-verb usage | `occurrences / 5` using a **36-entry** verb list matched as `\bverb\w*\b` | 5 verbs |
| Quantified impact | `matches / 3` via percentage / headcount / revenue regexes | 3 matches |

**Two weight regimes** (`resume_scorer.py:122–137`):

| Sub-score | With job description | Without job description |
|-----------|---------------------|--------------------------|
| keyword_match | **0.35** | 0.00 |
| section_completeness | **0.20** | **0.30** |
| action_verb_usage | **0.15** | **0.25** |
| quantified_impact | **0.15** | **0.25** |
| formatting_parseability | **0.15** | **0.20** |
| **Σ** | **1.00** | **1.00** |

The no-JD regime deliberately redistributes the 0.35 keyword weight to
structure-related sub-scores, because without a target job description there is no
defensible keyword set — this is how requirement **R2** is honoured (a user always
sees which component is weak).

**Deterministic suggestion generator:** ≥5 contextual rules, e.g. missing Skills
section → "Add a dedicated Skills section"; action-verb sub-score < 0.4 → "Use more
action verbs (led, implemented, improved…)"; quantified impact < 0.4 → "Quantify
achievements"; keyword < 0.4 with a JD → "Include more keywords from the target job
description"; (structure path only) projects without a digit → "Quantify your
projects". When Groq/Gemini is available, `enhance_suggestions()` rewrites up to
**6** of these more concretely; otherwise the rule-based list is returned.

**Document parsing** (`resume_parser.py`, 913 lines): PDF via PyMuPDF
(`page.get_text("text")`, falling back to the `fitz` import name), DOCX via
python-docx (paragraphs **then** table rows as `"cell | cell | cell"`), TXT/MD via
utf-8 → utf-16 → latin-1 decode fallback. Files under **40** readable characters
after stripping are rejected as scanned images (HTTP 400) — no OCR is attempted, by
design, to stay within the zero-cost constraint.

Structured extraction uses a 20-key section-header map with **~150 aliases**, then
LLM extraction (`max_tokens` 2000) with a **deterministic regex fallback** if the
LLM is unavailable or omits the candidate's name. Caps: 10 experience entries,
6 education entries, 8 projects (500-char descriptions), 8 certifications,
8 languages (from a fixed 27-language vocabulary), 3 classified links (LinkedIn /
GitHub / portfolio). Skills are detected by word-boundary regex against the 267-name
taxonomy, matched **longest-first**.

### 6.4 Conversational interview agent

`interview_service.py` (708 lines) + `routers/interview.py`

#### 6.4.1 Grounding

`build_candidate_context(profile)` compiles name, skills, interests, career goal,
education, career stage, current role, target seniority, years of experience,
projects (≤5), certifications (≤8) and resume text (≤3000 chars), rendered into a
human-readable summary (skills ≤15, interests ≤8, resume excerpt ≤2000 chars). This
is the mechanism satisfying **R4**: the agent cannot ask a memorised question
because it conditions on what the candidate just said *and* on their real profile.

#### 6.4.2 The 3-phase interview arc

```
WELCOME     greet by name, reference something from the profile, request an intro
            (explicitly: "this is NOT a real question")
EXPLORATION ask 5–8 substantive questions across projects, skills, technical
            knowledge, problem-solving, teamwork; follow up on interesting answers;
            push back once on vague answers
WRAP UP     after 5+ questions across topics, close warmly
```
Answer-quality routing: GOOD → acknowledge + new topic; VAGUE (too short) → push
for specifics **once**; WRONG → correct respectfully + move on; STRUGGLING (3+
weak answers) → wrap up encouragingly. Prompt constraints: never end before 5 real
questions, never exceed 10, never say "As an AI", respond only with
`{"reply": ..., "end": ...}` JSON.

#### 6.4.3 Termination — decided by the backend, not the model

This is a deliberate reliability choice. The interview ends when **any** of:
1. `interviewer_count + 1 ≥ SOFT_MAX_QUESTIONS` (**25**) — the hard soft-cap;
2. `interviewer_count + 1 ≥ 5` **and** the reply matches one of **10** wrap-up
   phrases ("that covers everything", "that concludes", "great, thank you", …);
3. `user_wants_to_end(answer)` — a regex covering "I'm done", "that's enough",
   "let's wrap this up", "no more questions", etc.

Because the model sets `end=true` is never trusted on its own, we avoid the
observed failure mode of LLM agents ending after the introduction. When a question
cap triggers, the wrap-up reply is deliberately **not** appended to the transcript.

#### 6.4.4 Rule-based fallback — a quantitative rubric

When no LLM is available, `_fallback_turn` uses a curated bank
(6 behavioural questions; 6 technical questions for each of 5 role IDs; 4 generic
technical; a per-role mixed bank) plus heuristic follow-ups: probe a mentioned
role-required skill if the answer was < 160 chars; if < 25 words and fewer than 2
consecutive vague answers, ask for depth; if the answer describes work but names no
outcome, ask for the measurable result; if > 120 chars, ask what they would do
differently.

`_fallback_report` computes a fully deterministic report:

```
avg_words   = mean word count per answer
filler_rate = 100 × (filler tokens) / (total tokens)      # FILLER_WORDS: um, uh, like,
                                                          # basically, you know, kind of, sort of
communication  = min(100, avg_words × 1.2)
technical_depth= min(100, 12 × |role-skill mentions|)
structure      = min(100, 8  × |first/second/then/finally/step/because|)
confidence     = max(0, 100 − 3 × filler_rate)
overall        = mean(communication, technical_depth, structure, confidence)
```
Per-question score = `clamp(35 + 0.8 × answer_words, 30, 95)`.
Readiness thresholds: ≥ 80 "Interview-ready"; ≥ 60 "Partially ready"; ≥ 40 "Early
stage"; else "Not yet ready". Verdict thresholds: ≥ 80 "Strong hire"; ≥ 65 "Hire";
else "Needs practice".

**Note for the paper:** the LLM path scores **5** competency dimensions
(communication, technical_depth, problem_solving, experience_relevance, confidence)
with an overall score the model assigns directly (no formula is specified to it),
whereas the heuristic path scores **4** dimensions by arithmetic mean. This
asymmetry is a genuine limitation (§10.3).

### 6.5 Real-time full-duplex voice interview

`WS /interview/sessions/{id}/ws` + `stt.py` + `tts.py`

| Stage | Technology | Detail |
|-------|-----------|--------|
| Capture | Browser Web Speech API | continuous recognition with interim results |
| Transport | WebSocket, JSON + binary frames | cookie **or** `?token=` auth; policy-violation close code 1008 |
| STT | Groq `whisper-large-v3-turbo` (binary-audio path) | `temperature=0.0`, multipart upload, 20 s timeout; extension inferred from MIME type |
| LLM | Groq, streaming | token deltas split into sentences on `(?<=[.!?])\s+` |
| TTS | `edge-tts` (free, no key) | one MP3 chunk per finished sentence, streamed as bytes |
| Barge-in | `{"type":"interrupt"}` | cancels in-flight LLM/TTS; client echo-filters using server `partial` events |
| Ordering | bounded queues (`maxsize=16`) with retry-sleep producer + consumer | **audio bytes are sent before the sentence text**, so speech starts before the transcript catches up |

**Pipeline architecture.** A `producer()` coroutine consumes the streamed turn and
pushes sentences onto a bounded `asyncio.Queue`, using a
`while True: put_nowait(...) except QueueFull: await asyncio.sleep(0.01)` retry
loop plus a sentinel with the same retry pattern. A `consumer()` streams TTS audio
first, then emits `{"type":"partial","text":...}` per sentence. Both run inside an
`asyncio.TaskGroup` with `except* Exception` swallowing. This ordering guarantees
perceived latency stays low without requiring true token-level streaming — an
honest engineering trade-off (the sentence split happens on the *completed* reply).

### 6.6 Job data acquisition

#### 6.6.1 Seven-provider cascade with health tracking

`services/job_api_manager.py` — priority order, self-imposed monthly budget, auth:

| # | Provider | Priority | Monthly budget | Auth | Timeout |
|---|----------|----------|-----------------|------|---------|
| 1 | **JSearch** (RapidAPI) | 1 | 500 | `x-rapidapi-key` header | 20 s |
| 2 | **Jooble** | 2 | unlimited | key in URL path | 20 s |
| 3 | **Adzuna** | 3 | 250 | HTTP Basic | 20 s |
| 4 | **SerpAPI** (Google Jobs) | 4 | 100 | `api_key` query param | 25 s |
| 5 | **ScrapeDo** (Indeed proxy) | 5 | 1000 | `token` query param | 30 s |
| 6 | **Remotive** | 6 | unlimited | **none** | 20 s |
| 7 | **Arbeitnow** | 7 | unlimited | **none** | 20 s |

Health state per provider: `calls_this_month`, `monthly_limit`, `exhausted_until`,
`consecutive_errors`, `last_error`, `has_key`. Rules: HTTP 429 ⇒ mark exhausted
(default **30 days**; Remotive/Arbeitnow **24 h**); **5** consecutive errors ⇒
**5-minute** cooldown; success ⇒ reset error counter and increment the monthly
counter. A provider is skipped when exhausted, over quota, keyless-when-required,
or in cooldown.

**Semantics — first-non-empty-wins, not a merge.** The first provider returning ≥ 1
result short-circuits the chain; returning an empty list advances to the next
provider *without* being recorded as an error. Only the winning provider's results
are cached (24 h TTL, in-process, purged when > 500 entries).

Because the last two providers need no key, the chain **always** terminates in a
result or an empty list — never an exception.

#### 6.6.2 Salary localisation (INR)

Source providers report USD. Conversion is applied in the normalisation layer:

```
USD_TO_INR = 83.0                     # single module constant, trivially tunable
salary_inr = round(usd × 83.0)        # integer rupees
```
Rendering uses **Indian digit grouping** (last three digits, then pairs — so
6 225 000 → "62,25,000"), preserving the source pay period:
`"₹62,25,000 - ₹99,60,000/yr"`, `"₹3,735/hr"`. `min_salary` / `max_salary` are
emitted as numeric INR so the frontend can filter numerically; the UI ladder is
`₹5L+ / ₹10L+ / ₹15L+ / ₹20L+ / ₹30L+`.

#### 6.6.3 Query narrowing under quota pressure

`job_fetcher.py` sends the **full profile** to the LLM, which generates 5–8
specific job titles with fit scores; a verification pipeline validates each (skill
relevance, seniority alignment, dedup); only the **top 2–3** titles are sent to
JSearch. This replaced 12–18 blind skill-concatenation queries per user, cutting
API consumption ~80–85% and raising the sustainable user ceiling from ~38 to
~150–200 users/month on the 500-request JSearch tier (`DECISIONS.md`).

### 6.7 Roadmap generation and per-skill progress

`roadmap_generator.py` builds four stages — **Foundations → Core Skills → Projects
& Portfolio → Interview Prep** — for the pinned role, drawing curated resources
from `learning_resources.json` (a Google search-URL fallback guarantees a roadmap is
never empty).

**Curated resource corpus (verified):** **139 skills** mapped to **278 resource
entries** (**267 unique URLs**) across ~170 distinct domains — Coursera (36),
freeCodeCamp (13), Microsoft Learn (9), MDN (5), Udemy (5), KodeKloud (5), OWASP
(4), Apple Developer (4), Android Developers (4), GitHub (4), Kaggle (3), Figma
(3), and official documentation for PostgreSQL, Redis, Docker, Kubernetes,
Terraform, Ansible, Kafka, PyTorch, TensorFlow, scikit-learn, GraphQL, and others.

**Progress semantics.** Completion is tracked **per skill**, persisted as
`"skill:<name>"` tokens in `roadmap_progress.completed`; legacy whole-stage titles
(e.g. `"Foundations"`) are still accepted and expanded to all of that stage's
skills for backward compatibility. Progress percentage =
`completed_skills / total_skills × 100`. The shared helpers `compute_progress()`
and `ordered_completed()` are used by **both** the roadmap router and the dashboard
router, so the progress bar and the dashboard statistic can never disagree.

The data file is the source for both roadmap resources and content API responses;
resource URLs are verified live (a broken Udemy Docker link returning HTTP 404 was
found and replaced during review).

---

## 7. API surface

Full request/response examples are in `docs/API.md`. Summary of the ~45 endpoints:

| Group | Endpoints |
|-------|-----------|
| Health | `GET /health`, `GET /` |
| Auth | `POST /auth/register`, `POST /auth/login`, `GET /auth/me` |
| Profile | `GET/PUT /profiles/me`, `POST /profiles/`, `POST /profiles/pin-role` |
| Recommendations | `POST /recommendations/`, `GET /recommendations/me` |
| Roadmap | `POST /roadmap/`, `GET /roadmap/me`, `PUT /roadmap/me/progress` |
| Resume | `POST /resume/analyze`, `POST /resume/upload`, `GET /resume/me` |
| Jobs | `GET /jobs/auto-fetch`, `POST /jobs/live-search`, `GET /jobs/search`, `POST /jobs/save`, `DELETE /jobs/save`, `GET /jobs/saved` |
| Interview | `POST /interview/sessions`, `POST /interview/sessions/{id}/answer`, `POST /interview/sessions/{id}/complete`, `GET /interview/sessions`, `GET /interview/sessions/{id}`, `WS /interview/sessions/{id}/ws` |
| Content | `GET /content/{roles,skills,resources,stats}` |
| Dashboard | `GET /dashboard/me` |

All feature endpoints require a valid JWT. Design note: the frontend never calls
the backend cross-origin; every call goes through the same-origin Next.js proxy
(`app/api/[...path]/route.ts`), which both eliminates CORS complexity in the browser
and keeps the token in an httpOnly cookie.

---

## 8. Graceful degradation (3-tier resilience model)

This section substantiates **R3** and is a core contribution (C8).

### 8.1 Tiers

| Tier | Condition | Behaviour |
|------|-----------|-----------|
| 1 | All services available | LLM-enhanced explanations, neural + LLM re-ranking, LLM interview + report, live multi-API job search, rule-based resume suggestion enhancement, LLM resume extraction |
| 2 | LLM unavailable (no Groq/Gemini key) | Every LLM feature silently falls back: template role explanations, rule-based job enrichment (**never alters scores**), deterministic interview question banks + heuristic follow-ups, the §6.4.4 quantitative report, rule-based resume suggestions, regex-based resume extraction |
| 3 | Job APIs unavailable | Cascade falls through to the two keyless providers (Remotive, Arbeitnow), which cannot be exhausted |
| 4 | scikit-learn unavailable | `get_embedding()` returns `None`; career scoring switches to the `0.85·coverage + 0.15·interest` regime; job matching switches to keyword-overlap scoring |
| 5 | Database unreachable | Authenticated endpoints return errors; the UI's gated loading state prevents rendering a broken app |

### 8.2 Design consequence

`llm_client.py` is contractually **non-raising**: every entry point returns `None` on
any failure, and callers treat `None` as "use the fallback". This is why the fallback
paths in §6 are not speculative — they are continuously exercised whenever a key is
absent, which is the default local configuration.

---

## 9. Evaluation protocol

> ⚠ **This section is a protocol, not a report.** The tables are empty because the
> measurements have not been run. Fill them in with real data before submission.
> Any figure invented here would be academic misconduct and is trivially detectable
> in a viva (you will be asked how you measured it).

### 9.1 Instruments

| Metric | Definition | Instrument |
|--------|-----------|-----------|
| **M1** Recommendation NDCG@5 | Career roles ranked vs. a self-reported "actual target role" | n = 30 profiles; ground truth = the role the user says they want |
| **M2** Precision@10 | Fraction of top-10 jobs with ≥ 60% required-skill coverage | n = 30 profiles × 20 job queries |
| **M3** MMR coverage gain | Distinct companies / distinct skill-sets among top-10, with vs. without MMR | paired t-test on the same query set |
| **M4** ATS revision gain | Δ ATS score after the user applies ≥ 3 suggestions | pre/post on the same resume, n = 20 |
| **M5** ATS sub-score validity | Correlation between each sub-score and an independent human rating of resume quality (1–5, 2 raters, Cohen's κ) | Spearman ρ |
| **M6** Interview report usefulness | System Usability Scale (SUS) + a 5-item usefulness Likert, LLM report vs. static-bank report | within-subject, counterbalanced, n = 20 |
| **M7** Interview score validity | Correlation between the agent's `overall_score` and a human panel's holistic rating | Spearman ρ |
| **M8** Fallback parity | Feature success rate with keys vs. without keys | automated: run the suite twice |
| **M9** Latency | p50 / p95 per endpoint; time-to-first-audio in voice mode | server timing + client instrumentation |

### 9.2 Baselines

- **B1** — naive keyword-overlap job ranking (the §6 tier-4 fallback).
- **B2** — top-*k* by recency (no personalisation), representing a job board.
- **B3** — single opaque ATS score (sub-scores hidden), for M4/M5.
- **B4** — fixed question-bank interview, for M6/M7.

### 9.3 Result tables to complete

**RQ1 / M1 — Career recommendation quality**

| System | NDCG@5 | Precision@3 | Mean explanation helpfulness (1–5) |
|--------|--------|-------------|-----------------------------------|
| Margito | TODO | TODO | TODO |
| Single-tool baseline | TODO | TODO | n/a |

**RQ2 / M2, M3 — Job ranking**

| System | Precision@10 | Distinct companies @10 | Distinct skill-sets @10 | p95 latency |
|--------|---------------|------------------------|--------------------------|-------------|
| B1 keyword overlap | TODO | TODO | TODO | TODO |
| B2 recency | TODO | TODO | TODO | TODO |
| Margito LTR only | TODO | TODO | TODO | TODO |
| Margito LTR + MMR | TODO | TODO | TODO | TODO |
| Margito full (live APIs) | TODO | TODO | TODO | TODO |

**RQ3 / M4, M5 — ATS scoring**

| Condition | ATS before | ATS after | Δ | SUS |
|-----------|-----------|-----------|---|-----|
| B3 opaque score | TODO | TODO | TODO | TODO |
| Margito sub-scores | TODO | TODO | TODO | TODO |

Sub-score validity (Spearman ρ vs. human rating):

| Sub-score | ρ | p |
|-----------|---|---|
| keyword_match | TODO | TODO |
| formatting_parseability | TODO | TODO |
| section_completeness | TODO | TODO |
| action_verb_usage | TODO | TODO |
| quantified_impact | TODO | TODO |
| **overall ATS** | TODO | TODO |

**RQ4 / M6, M7 — Interview agent**

| Condition | SUS | Usefulness (1–5) | ρ(score, human rating) |
|-----------|-----|-------------------|------------------------|
| B4 static bank | TODO | TODO | TODO |
| Margito conversational | TODO | TODO | TODO |

**RQ5 / M8, M9 — Degradation and performance**

| Capability | With keys | Without keys | Parity |
|------------|-----------|---------------|--------|
| Recommendations returned | TODO | TODO | TODO |
| Job matches returned | TODO | TODO | TODO |
| Interview questions adaptive | TODO | TODO | TODO |
| Report generated | TODO | TODO | TODO |

| Endpoint | p50 (ms) | p95 (ms) |
|----------|-----------|----------|
| `POST /recommendations/` | TODO | TODO |
| `GET /jobs/auto-fetch` | TODO | TODO |
| `POST /resume/analyze` | TODO | TODO |
| `POST /interview/sessions/{id}/answer` | TODO | TODO |
| Voice: time-to-first-audio | TODO | TODO |

### 9.4 Profile-consistency test (verifies R1)

Procedure: create a profile; record recommendations, roadmap progress and dashboard
statistics; add one skill; re-request each endpoint; assert the outputs changed
where expected and the roadmap/dashboard progress figures remain mutually
consistent. Expected: roadmap progress and `dashboard.roadmap_progress` must always
agree (both call `compute_progress`).

### 9.5 Human study outline

Recruit 20–30 student volunteers. Within-subject, counterbalanced crossover:
each participant completes one task under Margito and the equivalent under a
single-purpose tool (e.g. ATS scanner for M4; a fixed-bank interview app for M6).
Collect SUS, task-completion time and a 5-item usefulness scale. Analyse with
paired tests; report effect sizes and confidence intervals. Obtain informed
consent and anonymise all data (§11.2).

### 9.6 Threats to internal validity

- **Learning effect** — participants improve across conditions; mitigated by
  counterbalancing and using different tasks per condition.
- **Self-reported ground truth** for M1 is a weak label; mitigated by treating it
  as ordinal and reporting rank correlation rather than accuracy.
- **Free-tier API variance** — live job results change between runs; mitigated by
  caching query results during a measurement window and reporting the date.
- **Small n** — a minor-project constraint; mitigated by reporting effect sizes and
  confidence intervals rather than significance alone.

---

## 10. Limitations and known defects

Including this section is a strategic advantage, not a weakness: it demonstrates
command of the artefact.

### 10.1 The `job_postings` table is empty (no seeded dataset)

**Finding.** `backend/app/data/seed_job_postings.json` does not exist;
`scripts/seed_db.py` only runs `init_db()` + a column migration; no code path
inserts into `job_postings`.

**Consequence.** `job_matcher.py` — the pgvector cosine retrieval path with the
HNSW index — is fully implemented and indexed but returns an empty result set in
production. Its only caller is the dashboard's `_match_strength`, which is wrapped
in `try/except` and degrades to `0.0`. **Live job results come exclusively from the
external-API pipeline (§6.6), which does not use the database.**

**Why it matters.** The system's "semantic job matching via pgvector" claim is
true of the *code* but not of the *running system*. In the paper, describe job
matching as **live multi-API retrieval followed by 31-feature LTR re-ranking**, and
list the vector store as provisioned-but-unpopulated future work (§11.1).

### 10.2 MMR relevance term is inert (latent defect)

**Finding.** `ranker.py:128` reads `_match_score`; `recommender.py:42` writes
`match_score`. The leading underscore is a typo that silently zeroes the relevance
term, so MMR currently optimises diversity only.

**Consequence.** Results are ordered by diversity after the top-ranked seed rather
than by a genuine relevance/diversity trade-off. No crash, no error — it fails
silently, which is precisely why it survived review.

**Fix.** One-character change (`_match_score` → `match_score`). Note that fixing it
*will* change result ordering, so it should be accompanied by re-running M2/M3.

### 10.3 Interview scoring is asymmetric between LLM and fallback paths

The LLM path scores 5 competency dimensions and lets the model assign
`overall_score` directly (no formula is given to it). The heuristic path scores 4
different dimensions by arithmetic mean. Therefore **an overall score produced with
the LLM is not directly comparable to one produced without it**, which weakens M8
(parity testing) and makes longitudinal score tracking across configuration changes
ambiguous. A defensible fix is to specify an explicit weighted formula to the model
and align the heuristic path's dimensions.

### 10.4 Lexical, not semantic, retrieval

Because embeddings are hashed n-grams (§6.1.1), synonym-rich and
distributional-similarity cases are missed. Mitigated by the knowledge graph, not
solved.

### 10.5 Free-tier operational ceiling

Sustained throughput is bounded by JSearch's 500 requests/month. The query-narrowing
optimisation (§6.6.3) raises the ceiling to ~150–200 users/month but does not remove
it. Beyond that, the cascade relies on the two keyless providers, which return
remote-only, mostly non-Indian roles — so **the localisation of §6.6.2 is partly
cosmetic under quota exhaustion**, a tension worth acknowledging.

### 10.6 Regex fragility in the ATS scorer

Several heuristics are brittle in ways we have verified:
- The quantified-impact percentage regex requires a word character immediately after
  `%`, so `"grew 25%"` at the end of a sentence is **not** counted.
- `'delivered'` appears **twice** in the 36-entry action-verb list, so every
  `delivered*` token is double-counted.
- Skill detection in resumes is word-boundary regex, so `C` and `R` (filtered out by
  a `len ≥ 2` guard) are never detected.

These are honest limitations of a deterministic, zero-dependency design and are
reasonable future targets.

### 10.7 Other constraints

- Schema evolution is `create_all` + idempotent `ALTER TABLE` migrations; **Alembic
  is installed but not configured**.
- Interview transcripts and resume text are stored in plaintext JSONB (§11.2).
- No automated test covers the 31-feature scorer, MMR, or the knowledge graph; the
  29 tests cover auth, profile, recommendations, roadmap, resume, jobs, interview,
  health and CORS.

---

## 11. Future work

### 11.1 Short term

1. **Populate the vector store** — build a seed corpus of real postings with
   embeddings so the pgvector path is live and M2 can compare vector vs. live-API
   retrieval (§10.1).
2. **Fix the MMR key typo** and re-run M2/M3 (§10.2).
3. **Unify interview scoring** across LLM and fallback paths with one explicit
   formula (§10.3).
4. **Replace hashed embeddings with a transformer encoder** (MiniLM-L6-v2, 384-dim)
   for genuine semantic recall; this was the original design intent and requires
   adding `sentence-transformers`.
5. **Repair the ATS regexes** identified in §10.6.
6. **Add unit tests** for the feature engine, ranker and skill graph — currently
   untested.

### 11.2 Medium term

7. **Learned re-weighting.** Replace `_adaptive_weights` with weights fitted from
   aggregated, privacy-preserving feedback (e.g. which ranked jobs the user saved),
   keeping the deterministic path as the cold-start fallback.
8. **Explicit relevance calibration** — train a small model on
   skill-coverage labels to predict match scores, enabling a proper NDCG objective.
9. **Configure Alembic** for versioned migrations.
10. **Personalised resume generation** from the saved profile (the data is already
    collected during onboarding).

### 11.3 Long term / research directions

11. **Longitudinal outcome study** — measure whether users who complete the roadmap
    demonstrably improve ATS scores and interview readiness versus a control group.
12. **Fairness audit** — evaluate whether match scores exhibit systematic bias
    across demographic proxies in profiles (following the methodological precedent
    of Raghavan et al., 2020).
13. **Multi-modal interview input** — screen-share coding tasks with automated
    assessment.
14. **Localised opportunity data** — integrate India-specific job sources so
    localisation is structural rather than a currency conversion.
15. **Aptitude and foundational-skill assessment** to complement self-reported
    profiles, addressing the honesty limitation of self-report (§12).

---

## 12. Ethical considerations

| Consideration | Mitigation implemented |
|---------------|------------------------|
| **PII exposure** — resumes, transcripts and profiles are personal data | Stored server-side only; **never** sent to any third-party LLM in raw form beyond the prompt required for the specific task; no résumé data is used for model training by this project |
| **Third-party LLM transmission** — user content is sent to Groq/Gemini for explanations and interview turns | Disclosed; every LLM call is optional and the system is fully functional without it (§8) |
| **Automated hiring decisions** — a match score could be misread as a hiring decision | Scores are presented as **advisory self-assessment aids**, not employer decisions; the report explicitly frames itself as practice feedback |
| **Self-report honesty** — users may overstate skills | Partially mitigated by resume parsing (§6.3) as an independent artefact; listed as future work (§11.3-15) |
| **Accessibility** — the voice interview assumes microphone access | A full **text** path exists for every interview feature (§8 tier 2); answers may be typed at any time |
| **Bias** | §11.2-12 proposes a fairness audit; the deterministic scorer's weights are published so they can be inspected for discriminatory effects |
| **Data ownership** | Users can delete their account; all personal data is in tables cascade-deleted with the user row (`ON DELETE CASCADE`) |

---

## 13. Conclusion

Margito demonstrates that the highest-value career-guidance systems are those that
**close the loop** between the learner's stated state and their next concrete
action. Its individual components — coverage-weighted career scoring, a
sub-score-bearing ATS scorer, a transcript-grounded interview agent — are
unsurprising in isolation; the contribution is their integration under a shared
profile, and the discipline of building every one of them with a deterministic
fallback so the whole system remains useful when no external AI service is
reachable. That property is what makes a $0, free-tier-only deployment viable,
and it is also what makes the system's behaviour predictable enough to explain to a
user.

The system also illustrates that "AI-powered" carries an obligation to be honest
about what the AI actually contributes. We have therefore documented precisely where
the LLM is load-bearing, where it is cosmetic, and — in §10 — where it is entirely
absent. The next phase of work (a populated vector store, a corrected MMR objective,
a single unified scoring formula, and a longitudinal outcome study) is aimed at
converting a capable prototype into an evidenced system.

---

## Appendix A — Verified dataset statistics

| Asset | Verified value |
|-------|----------------|
| Skill taxonomy — categories | **11** |
| Skill taxonomy — canonical skills | **267** raw / **265** after the `len ≥ 2` filter |
| Skill taxonomy — aliases | **94** (all resolving within the canonical set) |
| Role requirements — roles | **56** (each with id, title, description, seniority, category, required_skills, nice_to_have) |
| Learning resources — skills covered | **139** |
| Learning resources — entries | **278** (**267** unique URLs) |
| Learning resources — distinct domains | ~170 (Coursera 36, freeCodeCamp 13, Microsoft Learn 9, MDN 5, Udemy 5, KodeKloud 5, OWASP 4, Apple 4, Android 4, GitHub 4, …) |
| Knowledge graph — stored edges | **258** (90 related pairs → 180 symmetric; 78 prerequisite) |
| Action verbs (ATS) | **36** entries / 35 unique (`delivered` duplicated) |
| ATS stop-words | **65** |
| Resume section keys + aliases | **20** keys, ~**150** aliases |
| Resume language vocabulary | **27** languages |
| Job APIs integrated | **7** (2 keyless) |
| Backend tests | **29** test functions across 10 modules |
| Backend source services | **18** |
| Frontend routes | **14** + API proxy routes |
| Documented endpoints | ~**45** |
| Infrastructure cost | **$0** |

## Appendix B — Constants quick-reference

| Constant | Value | Location |
|----------|-------|----------|
| `SOFT_MAX_QUESTIONS` | 25 | `interview_service.py:28` |
| Minimum questions before wrap-up | 5 | `routers/interview.py:159` |
| Wrap-up phrases | 10 | `routers/interview.py:37` |
| MMR λ | 0.6 | `ranker.py:30` |
| MMR similarity blend | 0.7 skill Jaccard + 0.3 title | `ranker.py` |
| LTR group weight — skill | 0.35 | `ranker.py:20` |
| Cohere blend | 0.6 LTR + 0.4 Cohere | `llm_reranker.py:325` |
| LLM/Cohere tie-break | 0.7 LLM + 0.3 Cohere | `llm_reranker.py:346` |
| LLM re-rank batch size | 10 | `llm_reranker.py:295` |
| Career score — coverage weight | 0.7 required + 0.3 nice-to-have | `recommendation_engine.py:95` |
| Career score — with embeddings | 0.55 coverage + 0.30 semantic + 0.15 interest | `recommendation_engine.py:158` |
| Career score — no embeddings | 0.85 coverage + 0.15 interest | `recommendation_engine.py:160` |
| Match-score clamp | 1.0 – 99.0 | `ranker.py:115` |
| ATS weights (with JD) | 0.35/0.20/0.15/0.15/0.15 | `resume_scorer.py:123` |
| ATS weights (no JD) | 0/0.30/0.25/0.25/0.20 | `resume_scorer.py:131` |
| Action-verb saturation | 5 occurrences | `resume_scorer.py:103` |
| Quantified-impact saturation | 3 matches | `resume_scorer.py:110` |
| Long-line penalty | 0.02 per line > 200 chars, cap 0.5 | `resume_scorer.py:69` |
| Embedding dimension | 384 (L2, word 1–2 grams) | `embedding_service.py:20` |
| `USD_TO_INR` | 83.0 | `job_api_manager.py:24` |
| Job cache TTL | 86 400 s (24 h), purge > 500 entries | `job_api_manager.py:57` |
| Provider error cooldown | 5 consecutive → 300 s | `job_api_manager.py:117` |
| Default rate-limit ban | 2 592 000 s (30 days) | `job_api_manager.py:109` |
| Resume max size | 5 MB | `resume_parser.py:23` |
| Resume min readable chars | 40 | `resume_parser.py:24` |
| Interview answer length | 1 – 4000 chars | `models/interview.py:19` |
| JWT expiry | 7 days | `auth_service.py` |
| LLM model | `qwen/qwen3.6-27b` (Groq) | `config.py` |
| STT model | `whisper-large-v3-turbo`, temperature 0.0 | `config.py:18` |
| Rerank model | `rerank-english-v3.0` | `config.py:28` |
| Skill-importance formula | 0.60 base + 0.25 connectivity + 0.15 centrality | `skill_graph.py:324` |

## Appendix C — Defect register (for internal use)

| ID | Defect | Severity | Location | Fix |
|----|--------|----------|----------|-----|
| **D1** | `_match_score` vs `match_score` — MMR relevance term always 0 | **High** (silent ranking degradation) | `ranker.py:128` | Rename to `match_score`; re-run M2/M3 |
| **D2** | `job_postings` never populated; `seed_job_postings.json` missing | **High** (feature dormant) | `scripts/seed_db.py` | Build seed corpus + embeddings |
| **D3** | Docs claim `all-MiniLM-L6-v2`; code uses `HashingVectorizer` | **High** (misrepresentation risk in viva) | `master_spec.md` §6, `docs/ARCHITECTURE.md` | Correct the docs |
| **D4** | `ActionVerb` list contains `'delivered'` twice → double counting | Medium | `resume_scorer.py:7,9` | Deduplicate the list |
| **D5** | Quantified-impact `%` regex requires a trailing word char | Medium | `resume_scorer.py:109` | Change `\b\d{1,3}%\b` → `\d{1,3}\s?%` |
| **D6** | `ApiHealth.is_available` final branch is dead code (`X and Y and False`) | Low | `job_api_manager.py:107` | Remove the branch |
| **D7** | `_remotive`/`_serpapi` pass `priority=` that `_get_health` ignores | Low | `job_api_manager.py:452,558` | Remove dead kwargs |
| **D8** | `f_salary_fit` stage ranges are USD-scale but salaries are now INR → feature saturates at 0.5 | **High** (silent feature corruption) | `feature_engine.py:295` | Rescale ranges to INR, or convert to USD before comparison |
| **D9** | Interview LLM path (5 dimensions) vs fallback path (4 dimensions) are not comparable | Medium | `interview_service.py:549,555` | Unify on one explicit formula |
| **D10** | `delivered` duplication also inflates the action-verb sub-score saturation | Low | same as D4 | same as D4 |
| **D11** | `_bank_question` clamps to the last bank entry instead of cycling → repeats one question | Low | `interview_service.py:353` | Use modulo indexing |
| **D12** | Stale status blocks: deployment marked "planned" though live; resume builder marked "not started" though built; test count 25 vs 29 | Low | `master_spec.md` §2.3, §13, §2.1 | Refresh status |

> **D8 deserves emphasis.** It was introduced by the INR conversion (2026-09-05):
> `feature_engine.f_salary_fit` compares a job's `max_salary` against hard-coded
> USD band ranges (20 000–250 000). Since `min_salary`/`max_salary` are now INR,
> every real salary exceeds `high × 2` and the feature returns a constant **0.5**,
> so salary fit no longer discriminates between jobs. It is not a crash — it is a
> silently dead feature, which is exactly the class of defect this register exists
> to catch. Fix before M2/M3 are run.