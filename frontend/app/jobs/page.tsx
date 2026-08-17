'use client'

import { useEffect, useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Briefcase, Globe, RefreshCw, Search, SlidersHorizontal, Target, ExternalLink, Heart } from 'lucide-react'
import { apiGet, apiPost, errorMessage } from '../../lib/api-client'
import type { JobMatch } from '../../lib/types'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import JobCard from '../../components/features/job-card'
import LoadingState from '../../components/features/loading-state'
import EmptyState from '../../components/features/empty-state'
import { cn } from '../../lib/utils'

const THRESHOLDS = [
  { value: 0, label: 'Any match' },
  { value: 40, label: '40%+' },
  { value: 60, label: '60%+' },
  { value: 75, label: '75%+' }
]

type Tab = 'search' | 'profile' | 'saved'

export default function JobsPage() {
  const reduce = useReducedMotion()
  const [profileText, setProfileText] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [locationFilter, setLocationFilter] = useState('')
  const [loading, setLoading] = useState(false)
  const [initialLoading, setInitialLoading] = useState(true)
  const [matches, setMatches] = useState<JobMatch[]>([])
  const [savedJobs, setSavedJobs] = useState<JobMatch[]>([])
  const [error, setError] = useState<string | null>(null)
  const [hasSearched, setHasSearched] = useState(false)
  const [threshold, setThreshold] = useState(0)
  const [tab, setTab] = useState<Tab>('search')
  const [savedUrls, setSavedUrls] = useState<Set<string>>(new Set())

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const [jobsRes, savedRes] = await Promise.allSettled([
          apiGet<{ matches: JobMatch[] }>('/jobs/me'),
          apiGet<{ saved: JobMatch[] }>('/jobs/saved'),
        ])
        if (active) {
          if (jobsRes.status === 'fulfilled') setMatches(jobsRes.value.matches || [])
          if (savedRes.status === 'fulfilled') {
            setSavedJobs(savedRes.value.saved || [])
            setSavedUrls(new Set((savedRes.value.saved || []).map((j) => j.url)))
          }
          setHasSearched(true)
        }
      } catch {
        /* no profile yet */
      } finally {
        if (active) setInitialLoading(false)
      }
    })()
    return () => { active = false }
  }, [])

  async function handleProfileMatch(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      const res = await apiPost<{ matches: JobMatch[] }>('/jobs/match', {
        profile_text: profileText,
        top_k: 12
      })
      setMatches(res.matches || [])
      setHasSearched(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  async function handleLiveSearch(e: React.FormEvent) {
    e.preventDefault()
    if (!searchQuery.trim()) return
    setLoading(true)
    setError(null)
    try {
      const res = await apiPost<{ matches: JobMatch[]; total: number }>('/jobs/live-search', {
        query: searchQuery.trim(),
        location: locationFilter.trim(),
        top_k: 20
      })
      setMatches(res.matches || [])
      setHasSearched(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  async function handleRefreshFromProfile() {
    setLoading(true)
    setError(null)
    try {
      const res = await apiGet<{ matches: JobMatch[] }>('/jobs/me')
      setMatches(res.matches || [])
      setHasSearched(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  async function loadSavedJobs() {
    try {
      const res = await apiGet<{ saved: JobMatch[] }>('/jobs/saved')
      setSavedJobs(res.saved || [])
      setSavedUrls(new Set((res.saved || []).map((j) => j.url)))
    } catch {
      /* ignore */
    }
  }

  const filtered = useMemo(
    () => matches.filter((m) => m.match_score >= threshold),
    [matches, threshold]
  )

  const tabs: { key: Tab; label: string; icon: React.ReactNode; count?: number }[] = [
    { key: 'search', label: 'Search live jobs', icon: <Search className="h-4 w-4" /> },
    { key: 'profile', label: 'Match my profile', icon: <Target className="h-4 w-4" /> },
    { key: 'saved', label: 'Saved', icon: <Heart className="h-4 w-4" />, count: savedJobs.length },
  ]

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
      <motion.div
        initial={reduce ? undefined : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto max-w-2xl text-center"
      >
        <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary-400/25 bg-primary-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-primary-300">
          <Globe className="h-3.5 w-3.5" /> Live job search
        </span>
        <h1 className="font-display text-4xl font-bold text-ink-fg md:text-5xl">
          Real jobs, <span className="text-gradient">real companies</span>
        </h1>
        <p className="mx-auto mt-4 max-w-lg text-[15px] leading-relaxed text-ink-muted">
          Search live job listings from LinkedIn, Indeed, and Glassdoor — matched to your skills and experience.
        </p>
      </motion.div>

      {/* Tab bar */}
      <div className="mx-auto mt-8 flex max-w-lg justify-center gap-1 rounded-2xl border border-white/10 bg-white/4 p-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => {
              setTab(t.key)
              if (t.key === 'saved') loadSavedJobs()
            }}
            className={cn(
              'flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all flex-1 justify-center',
              tab === t.key
                ? 'bg-primary-500/20 text-primary-200 shadow-sm'
                : 'text-ink-muted hover:text-ink-fg'
            )}
          >
            {t.icon}
            {t.label}
            {t.count !== undefined && t.count > 0 && (
              <span className="ml-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-primary-400/25 px-1.5 text-[10px] font-bold text-primary-200">
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Search live jobs */}
      {tab === 'search' && (
        <motion.form
          onSubmit={handleLiveSearch}
          initial={reduce ? undefined : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.05 }}
          className="glass-deep relative mx-auto mt-8 max-w-3xl overflow-hidden rounded-3xl p-6 shadow-lift sm:p-7"
        >
          <div aria-hidden className="absolute -right-16 -top-16 h-44 w-44 rounded-full bg-cyan-glow/10 blur-[70px]" />
          <div className="relative space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Job title or skills"
                id="search-query"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="e.g. Python developer, React frontend, ML engineer…"
              />
              <Input
                label="Location (optional)"
                id="search-location"
                value={locationFilter}
                onChange={(e) => setLocationFilter(e.target.value)}
                placeholder="e.g. Remote, New York, Berlin…"
              />
            </div>
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-ink-faint" />
              <div className="flex flex-wrap gap-1.5">
                {THRESHOLDS.map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => setThreshold(t.value)}
                    className={cn(
                      'rounded-full px-3 py-1.5 text-xs font-semibold transition-all duration-200',
                      threshold === t.value
                        ? 'bg-primary-500/20 text-primary-200 ring-1 ring-inset ring-primary-400/40'
                        : 'text-ink-muted hover:text-ink-fg'
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <Button type="submit" loading={loading} className="w-full sm:w-auto">
              {!loading && <Search className="h-4 w-4" />}
              {loading ? 'Searching live jobs…' : 'Search real jobs'}
            </Button>
          </div>
        </motion.form>
      )}

      {/* Match my profile */}
      {tab === 'profile' && (
        <motion.form
          onSubmit={handleProfileMatch}
          initial={reduce ? undefined : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.05 }}
          className="glass-deep relative mx-auto mt-8 max-w-3xl overflow-hidden rounded-3xl p-6 shadow-lift sm:p-7"
        >
          <div aria-hidden className="absolute -right-16 -top-16 h-44 w-44 rounded-full bg-cyan-glow/10 blur-[70px]" />
          <div className="relative">
            <Input
              label="Your profile summary"
              id="profile"
              value={profileText}
              onChange={(e) => setProfileText(e.target.value)}
              placeholder="e.g. Python developer with Django, REST APIs, SQL and Docker experience…"
            />
            <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-ink-faint" />
                <div className="flex flex-wrap gap-1.5">
                  {THRESHOLDS.map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      onClick={() => setThreshold(t.value)}
                      className={cn(
                        'rounded-full px-3 py-1.5 text-xs font-semibold transition-all duration-200',
                        threshold === t.value
                          ? 'bg-primary-500/20 text-primary-200 ring-1 ring-inset ring-primary-400/40'
                          : 'text-ink-muted hover:text-ink-fg'
                      )}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleRefreshFromProfile}
                  disabled={loading}
                  className="w-full sm:w-auto"
                >
                  <RefreshCw className="h-4 w-4" />
                  Use my saved profile
                </Button>
                <Button type="submit" loading={loading} className="w-full sm:w-auto">
                  {!loading && <Target className="h-4 w-4" />}
                  {loading ? 'Matching jobs…' : 'Find my matches'}
                </Button>
              </div>
            </div>
          </div>
        </motion.form>
      )}

      {/* Saved jobs */}
      {tab === 'saved' && (
        <div className="mx-auto mt-8 max-w-3xl">
          {savedJobs.length > 0 ? (
            <p className="mb-4 text-sm text-ink-muted">
              {savedJobs.length} saved job{savedJobs.length !== 1 ? 's' : ''} — bookmark any job to save it here.
            </p>
          ) : (
            <EmptyState
              icon={Heart}
              title="No saved jobs yet"
              description="Bookmark jobs you like — they'll show up here for easy access."
            />
          )}
        </div>
      )}

      {error && (
        <motion.p
          initial={reduce ? undefined : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="mx-auto mt-6 max-w-3xl rounded-xl border border-rose-soft/25 bg-rose-soft/8 px-4 py-3 text-sm text-rose-soft"
        >
          {error}
        </motion.p>
      )}

      <div className="mt-12">
        {loading || initialLoading ? (
          <LoadingState rows={4} />
        ) : tab === 'saved' ? (
          savedJobs.length > 0 ? (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {savedJobs.map((job, idx) => (
                <JobCard key={job.url} job={job} delay={idx * 0.05} isSaved={true} />
              ))}
            </div>
          ) : null
        ) : filtered.length > 0 ? (
          <>
            <div className="mb-8 flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-ink-fg">
                {filtered.length} of {matches.length} jobs match
              </h2>
              <span className="flex items-center gap-1.5 text-xs text-ink-faint">
                <ExternalLink className="h-3.5 w-3.5" />
                Click &quot;Apply&quot; to go to the original listing
              </span>
            </div>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {filtered.map((job, idx) => (
                <JobCard
                  key={job.id}
                  job={job}
                  delay={idx * 0.05}
                  isSaved={savedUrls.has(job.url)}
                />
              ))}
            </div>
          </>
        ) : hasSearched ? (
          <EmptyState
            icon={Briefcase}
            title={tab === 'search' ? 'No jobs found' : 'No matches found'}
            description={
              tab === 'search'
                ? 'Try different keywords — use specific skills like Python, React, or SQL for better results.'
                : 'Try different profile keywords to find matching roles.'
            }
          />
        ) : null}
      </div>
    </div>
  )
}
