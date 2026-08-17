# Margito — Deployment Guide

Complete guide to deploying Margito for free. This covers every step
from code push to a live, working application.

---

## Recommended Stack (100% Free)

| Layer | Service | Free Tier | Why |
|---|---|---|---|
| **Frontend** | Vercel | Unlimited deploys, 100 GB bandwidth/mo | Built for Next.js, instant deploys, auto SSL |
| **Backend** | Render | 750 hrs/mo, sleeps after 15 min idle | Python/FastAPI native, Docker support, managed |
| **Database** | Neon | 0.5 GB storage, 24/7 compute (limited) | Already using it, pgvector built-in |
| **CI/CD** | GitHub Actions | 2,000 min/mo (free repos) | Runs tests on every push |
| **Keep-Alive** | GitHub Actions cron | Free (public repos) | Prevents Render cold starts |

**Total cost: $0/month**

---

## Part 1: Deploy the Backend (Render)

### Step 1: Push to GitHub

Make sure your code is on GitHub:

```bash
git add .
git commit -m "Add deployment configs"
git push origin main
```

### Step 2: Create Render Account

1. Go to [render.com](https://render.com)
2. Sign up with your GitHub account
3. Click **New +** → **Web Service**

### Step 3: Connect Repository

1. **Connect a repository** → select your `Career-Guidance` repo
2. **Name:** `careerpilot-backend`
3. **Runtime:** Python
4. **Region:** Oregon (or closest to your users)
5. **Branch:** `main`

### Step 4: Configure Build & Start

Render auto-detects Python. Set these:

| Field | Value |
|---|---|
| **Build Command** | `pip install -r requirements.txt` |
| **Start Command** | `uvicorn app.main:app --host 0.0.0.0 --port $PORT` |

> **Important:** Render assigns a dynamic `$PORT`. Never hardcode port 8000.

### Step 5: Set Environment Variables

Go to **Environment** tab and add these:

```
PYTHON_VERSION=3.11

DATABASE_URL=postgresql+asyncpg://user:pass@ep-xxx.us-east-2.aws.neon.tech/neondb?sslmode=require

SECRET_KEY=<generate one — run: python -c "import secrets; print(secrets.token_hex(32))">

FRONTEND_URL=https://your-app.vercel.app

GROQ_API_KEY=gsk_...          # optional but recommended
GROQ_MODEL=qwen/qwen3.6-27b

EDGE_TTS_VOICE=en-US-AriaNeural
EMBEDDING_MODEL=all-MiniLM-L6-v2
EMBEDDING_DIM=384
```

### Step 6: Deploy

Click **Create Web Service**. Render will:
1. Clone your repo
2. Install Python 3.11
3. Install dependencies
4. Start the server

First deploy takes **2–5 minutes** (sentence-transformers downloads ~90 MB on first boot).

### Step 7: Verify

Once deployed, visit:
```
https://careerpilot-backend.onrender.com/health
```
Should return: `{"status": "ok"}`

### Step 8: Seed the Database

On Render, open **Shell** tab (or use the Render CLI):

```bash
python -m scripts.seed_db
python -m scripts.create_indexes
```

Or run these locally against your Neon database — the seed data goes to Neon, not Render.

---

## Part 2: Deploy the Frontend (Vercel)

### Step 1: Create Vercel Account

1. Go to [vercel.com](https://vercel.com)
2. Sign up with your GitHub account

### Step 2: Import Project

1. Click **Add New...** → **Project**
2. Import your `Career-Guidance` repo
3. **Framework Preset:** Next.js (auto-detected)
4. **Root Directory:** `frontend` (important — the Next.js app is in `frontend/`)

### Step 3: Set Environment Variables

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_API_URL` | `https://careerpilot-backend.onrender.com` |

> This tells the frontend proxy where to send API requests. Without it, requests go to `localhost:8000` which won't work in production.

### Step 4: Deploy

Click **Deploy**. Vercel will:
1. Install Node.js dependencies
2. Run `next build`
3. Deploy to their global CDN

First deploy takes **1–2 minutes**.

### Step 5: Verify

Visit your Vercel URL (e.g., `https://careerpilot.vercel.app`):
1. You should see the landing page
2. Click **Sign Up** → create an account
3. You should be redirected to onboarding
4. Complete onboarding → dashboard should load with real data

### Step 6: Update Backend CORS

Go back to **Render** → **Environment** and update:
```
FRONTEND_URL=https://your-actual-app.vercel.app
```

Render auto-redeploys when env vars change.

---

## Part 3: Prevent Cold Starts (Keep-Alive)

### The Problem

Render's free tier puts your backend to **sleep after 15 minutes** of no traffic. The first request after sleep takes **30–60 seconds** to respond while the server boots.

### The Solution

A GitHub Actions cron job pings your backend every 10 minutes, keeping it warm:

```yaml
# .github/workflows/keep-alive.yml (already in your repo)
schedule:
  - cron: "*/10 * * * *"  # every 10 minutes
```

### Step 1: Set Repository Secrets

Go to your GitHub repo → **Settings** → **Secrets and variables** → **Actions**:

| Secret Name | Value |
|---|---|
| `BACKEND_URL` | `https://careerpilot-backend.onrender.com` |
| `FRONTEND_URL` | `https://your-app.vercel.app` |

### Step 2: Enable the Workflow

The workflow is already in `.github/workflows/keep-alive.yml`. GitHub Actions enables scheduled workflows automatically after the first push to the default branch.

**Note:** GitHub Actions cron jobs only run on the **default branch** (`main` or `master`). Make sure your default branch has this file.

### How It Works

Every 10 minutes:
1. GitHub Actions spins up a Ubuntu runner
2. It curls `https://careerpilot-backend.onrender.com/health`
3. This hits Render's server, which resets the 15-minute idle timer
4. The runner goes away

**Result:** Your backend never sleeps. Cold starts are eliminated.

### Step 3: Verify Keep-Alive

After 15+ minutes without manual traffic, check:
```bash
curl -w "Time: %{time_total}s\n" https://careerpilot-backend.onrender.com/health
```

If it responds in **< 2 seconds**, the keep-alive is working. If it takes 30+ seconds, the server was sleeping (check that the cron workflow is enabled).

---

## Part 4: Required GitHub Secrets (Summary)

| Secret | Where | Purpose |
|---|---|---|
| `BACKEND_URL` | GitHub → Settings → Secrets → Actions | Keep-alive cron pings this URL |
| `FRONTEND_URL` | GitHub → Settings → Secrets → Actions | Keep-alive pings this URL too |

---

## Part 5: Environment Variables Reference

### Backend (Render Dashboard → Environment)

| Variable | Required | Default | Notes |
|---|---|---|---|
| `DATABASE_URL` | Yes | — | Your Neon connection string with `?sslmode=require` |
| `SECRET_KEY` | Yes | — | Random 64-char hex string for JWT signing |
| `FRONTEND_URL` | Yes | `http://localhost:3000` | Your Vercel URL (for CORS) |
| `GROQ_API_KEY` | No | `""` | Groq free tier key (enables LLM features) |
| `GROQ_MODEL` | No | `qwen/qwen3.6-27b` | LLM model name |
| `EDGE_TTS_VOICE` | No | `en-US-AriaNeural` | TTS voice |
| `EMBEDDING_MODEL` | No | `all-MiniLM-L6-v2` | Embedding model |
| `EMBEDDING_DIM` | No | `384` | Embedding dimensions |
| `PYTHON_VERSION` | No | `3.11` | Python version on Render |

### Frontend (Vercel Dashboard → Settings → Environment Variables)

| Variable | Required | Notes |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Yes | `https://careerpilot-backend.onrender.com` (no trailing slash) |

---

## Part 6: How the Deployed App Works

```
User's Browser
    │
    ▼
Vercel CDN (https://your-app.vercel.app)
    │  Next.js SSR / static pages
    │
    ├── / (landing page)
    ├── /login, /signup (auth pages)
    ├── /onboarding (8-step wizard)
    ├── /dashboard (real-time metrics)
    ├── /recommendations (career roles)
    ├── /roadmap (learning timeline)
    ├── /resume (ATS scoring)
    ├── /jobs (job matching)
    └── /interview (AI mock interview)
         │
         │  API calls go through /api/* proxy
         ▼
Render Backend (https://careerpilot-backend.onrender.com)
    │  FastAPI + Python 3.11
    │
    ├── /auth/* (register, login, me)
    ├── /profiles/* (onboarding data)
    ├── /recommendations/* (career matching)
    ├── /roadmap/* (learning plans)
    ├── /resume/* (ATS scoring)
    ├── /jobs/* (semantic matching)
    ├── /interview/* (AI agent)
    ├── /dashboard/* (aggregated metrics)
    ├── /content/* (seed data)
    └── /health (health check)
         │
         │  asyncpg + pgvector
         ▼
Neon PostgreSQL (your existing database)
    │  users · profiles · job_postings (vector)
    │  roadmap_progress · interview_sessions
    └── HNSW index for semantic search
```

---

## Part 7: Troubleshooting

### Backend won't start on Render

**Check logs:** Render Dashboard → Logs tab

Common issues:
- **ModuleNotFoundError:** Missing dependency. Make sure `requirements.txt` is up to date.
- **Database connection failed:** Check `DATABASE_URL` has `?sslmode=require` and the Neon database is accessible from Render's IPs.
- **First boot is slow:** sentence-transformers downloads the embedding model (~90 MB). Subsequent boots are fast.

### Frontend can't reach backend

**Check:** Vercel → Settings → Environment Variables

- `NEXT_PUBLIC_API_URL` must be set to your Render URL (no trailing slash)
- The backend's `FRONTEND_URL` must be set to your Vercel URL (for CORS)
- Both URLs must use `https://`

### Keep-alive isn't working

- Go to GitHub → Actions → Keep Alive → check if runs are enabled
- Verify `BACKEND_URL` secret is set correctly
- Check the workflow runs in the Actions tab (may take 10–20 minutes to appear after first push)

### Cold starts still happening

- The keep-alive cron runs every 10 minutes. If Render's idle timeout is 15 minutes, there's a 5-minute buffer.
- Render's free tier can occasionally take longer to wake up (30–90 seconds). This is normal and decreases after the first few requests.
- If you need faster cold starts, consider Render's paid tier ($7/mo) which keeps one instance always on.

### Database schema changes

After any ORM model change:
```bash
# Locally
cd backend
python -m scripts.seed_db  # runs migration + reseeds

# Or on Render Shell
python -m scripts.seed_db
```

---

## Part 8: Cost Summary

| Service | Free Tier | Overage |
|---|---|---|
| Vercel | 100 GB bandwidth/mo, unlimited deploys | $20/mo for Pro |
| Render | 750 hrs/mo, 512 MB RAM | $7/mo for paid tier |
| Neon | 0.5 GB storage, 24/7 compute (limited) | $19/mo for Pro |
| GitHub Actions | 2,000 min/mo (private), unlimited (public) | $0.008/min |
| Groq API | 30 req/min, 14,400 req/day | Pay-as-you-go |

**Total for demo/personal use: $0/month**

---

## Part 9: Alternative Deployment Options

### Railway (Alternative to Render)

- $5/mo credit (enough for always-on backend)
- No cold starts with the free credit
- Easier setup: just connect GitHub, set env vars, deploy
- Dashboard: [railway.app](https://railway.app)

### Fly.io (Alternative to Render)

- Free tier: 3 shared VMs, 160 GB bandwidth/mo
- No cold starts (always-on)
- Requires Docker (more setup)
- Dashboard: [fly.io](https://fly.io)

### Supabase (Alternative to Neon)

- Free tier: 500 MB database, 50k monthly active users
- Built-in auth (could replace custom JWT)
- Dashboard: [supabase.com](https://supabase.com)

### Cloudflare Pages (Alternative to Vercel)

- Free tier: unlimited requests, 10 GB bandwidth/mo
- Edge functions for the API proxy
- Dashboard: [pages.cloudflare.com](https://pages.cloudflare.com)

---

## Deployment Checklist

- [ ] Code pushed to GitHub
- [ ] Neon database is running (your existing setup)
- [ ] Backend deployed on Render with all env vars
- [ ] Backend `/health` returns `{"status": "ok"}`
- [ ] Database seeded (`python -m scripts.seed_db`)
- [ ] Frontend deployed on Vercel with `NEXT_PUBLIC_API_URL`
- [ ] Frontend loads and shows landing page
- [ ] Sign up / login works
- [ ] Onboarding wizard completes
- [ ] Dashboard shows real data
- [ ] Recommendations load
- [ ] Roadmap loads and progress saves
- [ ] Resume scoring works
- [ ] Job matching works
- [ ] Interview (text mode) works
- [ ] Keep-alive workflow is enabled in GitHub Actions
- [ ] Backend stays warm after 15+ minutes of no traffic
