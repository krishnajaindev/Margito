# Documentation & Code Accuracy Audit — Margito

**Date:** 2026-10-06 · **Scope:** all `.md` files vs. the actual implementation
**Purpose:** everything in this file was **verified against source code**. Read it
before your defence — several claims in the project's docs are wrong, and an
examiner who checks the code will find them.

---

## TL;DR — the three things that will get you caught

| # | Claim in the docs | Reality | Where it says it |
|---|-------------------|---------|------------------|
| **1** | "Embeddings: local `all-MiniLM-L6-v2` (384-dim)" | **False.** The code uses scikit-learn `HashingVectorizer`. `requirements.txt` has **no** `sentence-transformers` and **no** `torch`. This is a hashed lexical n-gram vector, **not** a neural embedding. | `master_spec.md` §6 AI/ML, §2.1; `AGENTS.md` §1; `docs/ARCHITECTURE.md` §6 |
| **2** | "100 seeded job postings" / "seed 100 jobs + embeddings" | **False.** `seed_job_postings.json` does not exist. `seed_db.py` only creates schema + migrates a column. **Nothing anywhere inserts into `job_postings`.** The table is empty and the pgvector path is dormant. | `master_spec.md` §7, §8, Feature 5 acceptance; `AGENTS.md` §3; `docs/ARCHITECTURE.md` §5 |
| **3** | "pgvector semantic job matching" as a live feature | Code-complete but **not running in production**. Live jobs come from 7 external APIs at request time; the database is not involved. | `master_spec.md` Feature 5, §10 |

---

## A. False or misleading claims

### A.1 `all-MiniLM-L6-v2` embeddings — **FALSE**
- **Says:** `master_spec.md` §6 "**Embeddings:** local `all-MiniLM-L6-v2` (384-dim, CPU, free — no embedding API)"; §2.1 "Seeded 100 jobs + embeddings".
- **Reality:** `backend/app/services/embedding_service.py` (54 lines) uses
  `HashingVectorizer(n_features=384, alternate_sign=False, norm="l2", ngram_range=(1,2), analyzer="word")`.
  `backend/requirements.txt` contains only `numpy` and `scikit-learn` — no
  `sentence-transformers`, no `torch`. No model is downloaded; `requirements.txt` is
  26 lines and fully enumerated above.
- **Why it matters:** "which embedding model do you use?" is a near-certain viva
  question. Answering "MiniLM" is unverifiable and wrong.
- **Correct answer:** *"scikit-learn HashingVectorizer — the hashing trick, 384 dims,
  L2-normalised, word unigrams + bigrams. I chose it over MiniLM deliberately: zero
  cold start, no model download, fixed dimensionality, and it satisfies pgvector's
  `vector(384)` requirement for free. Its limitation is that it's lexical, not
  semantic, which is partly why I built the skill knowledge graph to compensate.
  Swapping in MiniLM-L6-v2 is future work."*
- **Fix:** correct `master_spec.md` §6 + §2.1, `AGENTS.md` §1, `docs/ARCHITECTURE.md` §6.

### A.2 "100 seeded job postings" — **FALSE**
- **Says:** `master_spec.md` §7 repo layout (`seed_job_postings.json  (100 jobs)`),
  §8 "`job_postings` — 100 seeded rows", §2.1 "Seeded 100 jobs + embeddings into Neon",
  Feature 5 acceptance "seed dataset ≥ 100 postings"; `AGENTS.md` §3 "seed 100 jobs +
  embeddings"; `docs/ARCHITECTURE.md` §5 "`seed_embeddings_for_jobs()` persists embeddings".
- **Reality:**
  - `backend/app/data/` contains **only** 3 files: `learning_resources.json`,
    `role_requirements.json`, `skill_taxonomy.json`. **No `seed_job_postings.json`.**
  - `backend/scripts/seed_db.py` is 20 lines: it calls `init_db()` and
    `migrate_profiles()` and prints "Database schema ready." — **no inserts.**
  - Repo-wide search for `JobPosting(` returns **zero** constructions; the class is
    only ever `SELECT`ed (`job_matcher.py`).
  - The function `seed_embeddings_for_jobs()` **does not exist** anywhere in the repo.
- **Consequence:** `match_jobs()` returns `[]` on a fresh DB. Its only caller is
  `dashboard._match_strength`, wrapped in `try/except` → `0.0`.
- **Correct answer:** *"The pgvector retrieval path is fully implemented with a
  384-dim column and HNSW index, but I never shipped the seed corpus, so it's
  provisioned and dormant. In production job data is fetched live from a 7-provider
  API cascade and scored in-memory — the vector store is next-phase work."*

### A.3 "35+ numerical features" — inaccurate docstring
`feature_engine.py:2` says "35+ features"; the actual count is exactly **31**
(`ALL_FEATURE_NAMES`, group sizes 8+3+4+6+3+4+3). `recommender.py:5` correctly says 31.
Minor, but pick 31 in the paper.

### A.4 `job_recommender` described as a sub-package — **stale**
`AGENTS.md` §2/§6 and `docs/ARCHITECTURE.md` line 36 describe
`job_api_manager, job_recommender pipeline (skill_graph, feature_engine, ...)`.
There is **no `job_recommender/` directory** — these are **flat modules** in
`services/`: `recommender.py`, `feature_engine.py`, `ranker.py`, `llm_reranker.py`,
`skill_graph.py`. (A single 461-line `job_recommender.py` was split up in an earlier
refactor; a stale `.pyc` remains.)

### A.5 Stale status blocks
| Claim | Reality |
|-------|---------|
| §2.3 "Deployment to Vercel/Render (**locally runnable today**)" | **Deployed and live** — backend on Render, frontend on Vercel, `DEPLOY.md` (283 lines) documents it |
| §2.3 "Build an ATS-ready resume from the saved profile — **not started**" | **Built** — `frontend/components/features/resume-builder-form.tsx` exists |
| §2.1 "DONE (25/25 tests passing)" vs §14 "29 backend tests green" | Actual: **29** test functions across 10 files |

---

## B. Code defects (verified, silent — no crash, no error)

These matter because none of them raise an exception. They fail quietly.

### B.1 MMR relevance term is inert — **HIGH**
- `ranker.py:128` reads `j.get("_match_score", 0.0)`
- `recommender.py:42` writes `job_copy["match_score"] = match_score`
- **No code anywhere sets `_match_score`.** ⇒ `relevance ≡ 0.0` for every candidate,
  so `MMR = −0.4·max_sim` — a **pure diversity sort** that ignores relevance. The
  top-ranked job is still seeded first (line 131), so output looks plausible.
- **Fix:** one character. `match_score`. Then re-run the M2/M3 evaluations.

### B.2 `f_salary_fit` is dead after the INR conversion — **HIGH**
- `feature_engine.py:295–300` hard-codes USD bands: `student (20000, 60000)` …
  `lead (100000, 250000)`, default `(40000, 120000)`.
- Since 2026-09-05, `job_api_manager._normalize` emits `min_salary`/`max_salary` in
  **INR** (×83). A ₹8,00,000 job is `800000 > 250000 × 2`, so line 305–306 always
  returns **`sal_fit = 0.5`**.
- The feature carries weight 0.15 within the preference group (0.15 overall), so it
  now contributes a **constant** — it no longer discriminates between jobs.
- **Fix:** rescale `stage_ranges` to INR, or divide by `USD_TO_INR` before comparing.

### B.3 `'delivered'` duplicated in the action-verb list — MEDIUM
`resume_scorer.py:7` and `:9` both list `'delivered'`. Every `delivered*` match is
counted **twice**, inflating the action-verb sub-score. (36 entries, 35 unique.)

### B.4 Quantified-impact `%` regex is too strict — MEDIUM
`resume_scorer.py:109`: `\b\d{1,3}%\b`. Because `\b` after `%` only holds when
followed by a **word character**, `"grew 25%"` and `"reduced latency by 45%."` are
**not** counted, while `"45%X"` is. Fix: `\d{1,3}\s?%`.
Also note the third alternative `\bincreased by \d{1,3}%\b` is fully redundant with
the first.

### B.5 C and R are never detected in resumes — LOW
`resume_parser._canonical_skill_names()` filters `len(n) >= 2`, dropping `C` and
`R` from the 267-name taxonomy (→ 265). Word-boundary matching then can't recover them.

### B.6 Dead code / dead arguments
| Issue | Location |
|-------|----------|
| `is_available` final branch is `return X and Y and False` — always `False` | `job_api_manager.py:107` |
| `_remotive` and `_serpapi` pass `priority=` that `_get_health()` ignores | `job_api_manager.py:452, 558` |
| `_STREAMING_PERSONA`, `COMPLETE_MARKER`, `llm_stream`, `settings` imports unused in `interview_service.py` | `interview_service.py:16–17, 239–281` |
| `_flushable_sentence()` referenced only by tests | `interview_service.py:460` |
| `compute_final_score`-style local dict of sub-weights rebuilt every call | `ranker.py:33–61` |
| `_bank_question` clamps to the **last** bank entry instead of cycling ⇒ repeats one question | `interview_service.py:353` |

### B.7 Interview scoring is asymmetric — MEDIUM
LLM path = 5 competency dimensions, model assigns `overall_score` directly (no
formula in the prompt). Fallback path = **4** different dimensions
(`communication, technical_depth, structure, confidence`) by arithmetic mean.
An LLM-path score and a fallback-path score are **not comparable**, which weakens
any fallback-parity evaluation and longitudinal tracking.

---

## C. Test coverage gaps
29 tests across 10 files cover: health, cors, auth, profile, recommendations,
roadmap, resume (+upload), jobs, interview. **Untested:** the 31-feature engine,
the ranker/adaptive weights, MMR, the skill knowledge graph, the job API cascade,
the INR conversion, and the streaming voice WebSocket.

---

## D. Quick viva Q&A on the risky items

**"You said you use MiniLM — which one?"**
> "That was the original design target, but the shipped implementation uses
> scikit-learn's HashingVectorizer. `requirements.txt` has no sentence-transformers
> or torch. I went with hashing because it needs no model download, has zero cold
> start, and produces a fixed 384-dim vector that satisfies the pgvector column
> constraint for free. The tradeoff is it's lexical rather than semantic, so it
> misses synonym-only matches — that's why I built the skill knowledge graph to
> compensate. Moving to MiniLM-L6-v2 is on my future-work list."

**"You have 100 seeded jobs — show me."**
> "I planned a seed corpus, but it isn't in the repo — `seed_job_postings.json` was
> never written and `seed_db.py` only creates the schema. So the `job_postings`
> table is empty and the pgvector path returns nothing. In production the jobs page
> is served by a live 7-provider API cascade scored in memory by the 31-feature
> ranker. The vector store is provisioned but dormant — that's my first item in
> future work."

**"What does MMR do in your pipeline?"**
> "It trades relevance against diversity so the top results aren't near-duplicates
> from the same company. The objective is 0.6 × relevance − 0.4 × max similarity,
> where similarity is 0.7 skill-Jaccard plus 0.3 title similarity. I should flag a
> defect I found: the relevance term reads a key `_match_score` while the ranker
> writes `match_score`, so relevance currently evaluates to zero and it's operating
> as a pure diversity sort. One-character fix, and I'd re-run the evaluation
> because the ordering will change."

**"How does the salary filter work?"**
> "Source APIs return USD, so I convert at 83.0 in the normalisation layer and
> render Indian digit grouping — `₹62,25,000 - ₹99,60,000/yr` — preserving the pay
> period. `min_salary`/`max_salary` are numeric INR so the UI can filter on ₹5L/10L/
> 15L/20L/30L. That conversion has a side effect I found during this audit: the
> ranker's salary-fit feature still compares against USD bands, so it now returns a
> constant 0.5 for every job. I've logged it."

---

*Nothing in this audit has been committed.*