# Margito — Database

## 1. Platform

PostgreSQL 17 hosted on **Neon** (free tier), with the **pgvector** extension.
Connection is `DATABASE_URL` in `backend/.env` (format
`postgresql://user:pass@host:port/db?sslmode=require`). SQLAlchemy 2 async driver:
`postgresql+asyncpg`.

- Two databases exist on the same Neon project:
  - **`neondb`** — dev (schema created by `seed_db.py`; note `job_postings` holds no rows — no seed corpus exists)
  - **`margito_test`** — used by pytest (created once; see §5)

## 2. Schema

Tables are created by `init_db()` (`app/db.py`) at app startup
(`Base.metadata.create_all`). No alembic migrations yet — schema changes go
through `app/db_models.py`; for adding new columns to an existing table run the
idempotent migration `scripts/migrate_profile_fields.py` (also invoked by
`seed_db.py` and by the test conftest). ORM source of truth: `app/db_models.py`.

### users
| Column | Type | Notes |
|---|---|---|
| id | UUID (str) | PK, default `uuid4()` |
| email | varchar(320) | unique, indexed |
| name | varchar(120) | |
| password_hash | varchar(255) | bcrypt hash |
| created_at / updated_at | timestamptz | server default `now()` |

### profiles  (one per user)
| Column | Type | Notes |
|---|---|---|
| id | UUID (str) | PK |
| user_id | UUID | FK → users.id, **ON DELETE CASCADE**, unique |
| name | varchar(120) | nullable |
| education_level | varchar(60) | nullable |
| field_of_study | varchar(120) | nullable |
| education_institution | varchar(200) | nullable |
| graduation_year | int | nullable |
| skills | jsonb/list | `[{name, proficiency}]` 1–5 |
| interests | jsonb/list | string list |
| career_goal | text | nullable |
| resume_text | text | nullable |
| pinned_role | varchar(60) | nullable (role id) |
| career_stage | varchar(40) | nullable: `student` \| `fresher` \| `working_professional` \| `career_switcher` \| `returning` |
| years_of_experience | float | nullable |
| current_job_title | varchar(120) | nullable |
| target_seniority | varchar(30) | nullable |
| work_mode | jsonb/list | string list (Remote / Hybrid / On-site) |
| employment_type | jsonb/list | string list (Full-time / Part-time / Contract / Internship) |
| availability | varchar(60) | nullable |
| projects | jsonb/list | `[{name, description, link}]` |
| certifications | jsonb/list | string list |
| languages | jsonb/list | string list |
| links | jsonb/dict | `{platform: url}` |
| normalized_skills | jsonb/list | canonical skill names (computed) |
| categories | jsonb/list | detected categories (computed) |
| resume_analysis | jsonb/dict | last `ResumeOut` stored by `/resume/analyze` / `/resume/upload` (upload also stores the parsed `structure` inside this JSON) |
| created_at / updated_at | timestamptz | |

### job_postings  (seeded — 100 rows)
| Column | Type | Notes |
|---|---|---|
| id | varchar(60) | PK |
| title | varchar(200) | |
| company, location, employment_type | varchar | nullable |
| posted_at | varchar(60) | raw string |
| description | text | nullable |
| required_skills | jsonb/list | |
| nice_to_have | jsonb/list | |
| url | text | nullable |
| source | varchar(30) | default `"seed"` |
| **embedding** | `vector(384)` | scikit-learn `HashingVectorizer`, 384-dim L2-normalised (hashed word 1-2 grams; NOT a neural encoder) |

### roadmap_progress
| Column | Type | Notes |
|---|---|---|
| user_id | UUID | PK, FK → users.id ON DELETE CASCADE |
| role_id | varchar(60) | PK |
| completed | jsonb/list | per-skill tokens `"skill:<name>"` (legacy stage titles still accepted) |
| updated_at | timestamptz | |

### interview_sessions
| Column | Type | Notes |
|---|---|---|
| id | UUID (str) | PK |
| user_id | UUID | FK → users.id ON DELETE CASCADE, indexed |
| role_id | varchar(60) | nullable |
| role_title | varchar(120) | nullable |
| interview_type | varchar(30) | `behavioral` \| `technical` \| `mixed` |
| status | varchar(20) | `in_progress` \| `completed` |
| transcript | jsonb/list | `[{role, content, at}]` |
| report | jsonb/dict | nullable; set on complete |
| started_at / completed_at | timestamptz | |

## 3. pgvector

- Extension enabled by `init_db()`: `CREATE EXTENSION IF NOT EXISTS vector`.
- `job_postings.embedding` is `vector(384)` matching the embedding model
  (`EMBEDDING_DIM = 384`).
- **HNSW index** (cosine) is defined on the model and built by
  `python -m scripts.create_indexes`:
  ```sql
  CREATE INDEX IF NOT EXISTS job_embedding_hnsw_idx
  ON job_postings USING hnsw (embedding vector_cosine_ops);
  ```
- Semantic search in `job_matcher.py` uses cosine distance
  `embedding <=> :vec` ordered ASC, plus a keyword-overlap fallback so search
  still works if embeddings/DB are unavailable.

## 4. Seeding

```powershell
cd backend
.\.venv\Scripts\python.exe -m scripts.seed_db
```
- Creates tables + the `vector` extension, then runs the idempotent
  `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` profile migrations.
- **Jobs are now sourced exclusively from the live external-API cascade**
  (`services/job_api_manager.py`: JSearch → Jooble → Adzuna → SerpAPI → ScrapeDo →
  Remotive → Arbeitnow). There is **no** `seed_job_postings.json` in the repo and no
  code inserts into `job_postings`, so the table is provisioned and indexed but
  empty and `job_matcher.py` returns `[]`. See `DOC_ACCURACY_AUDIT.md`.

## 5. Tests & test DB

- pytest reads `DATABASE_URL` from the env and swaps the database name to
  **`margito_test`** (see `tests/conftest.py`).
- Create it once (Neon console → SQL editor):
  ```sql
  CREATE DATABASE margito_test;
  ```
- Tests create tables, run against the test DB, then drop them — the dev
  `neondb` data is never touched. The conftest also runs
  `scripts/migrate_profile_fields` after `create_all` so the test schema stays
  in sync with the model.
- LLM calls are disabled in tests (`GROQ_API_KEY` cleared) so tests exercise the
  rule-based fallback paths on purpose.

## 6. Changing the schema

1. Edit `backend/app/db_models.py`.
2. No alembic yet:
   - **New columns on an existing table** → add them to
     `backend/scripts/migrate_profile_fields.py` (it runs
     `ALTER TABLE … ADD COLUMN IF NOT EXISTS` per column, idempotently) and run
     `python -m scripts.migrate_profile_fields` on Neon (or just re-run
     `seed_db.py`, which runs the migration first).
   - **New tables** → `Base.metadata.create_all` will pick them up on next
     `init_db()`/`seed_db.py`.
3. Update this file + `master_spec.md` (§ 5–6) + `docs/API.md` if endpoints change.
4. Re-run `seed_db.py` and the pytest suite.
