'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  Briefcase, RefreshCw, SlidersHorizontal,
  MapPin, Building2, Wifi,
  ChevronDown, X, Sparkles,
  Search
} from 'lucide-react'
import { apiGet, errorMessage } from '../../lib/api-client'
import type { JobMatch } from '../../lib/types'
import { Button } from '../../components/ui/button'
import JobCard from '../../components/features/job-card'
import JobDetailModal from '../../components/features/job-detail-modal'
import LoadingState from '../../components/features/loading-state'
import EmptyState from '../../components/features/empty-state'
import { loadCachedJobs, saveCachedJobs } from '../../lib/job-cache'
import { cn } from '../../lib/utils'

type SortKey = 'relevance' | 'salary_high' | 'salary_low' | 'recent'

interface Filters {
  remote: boolean
  onsite: boolean
  hybrid: boolean
  employmentTypes: string[]
  minSalary: number
  publishers: string[]
}

const EMPTY_FILTERS: Filters = {
  remote: false,
  onsite: false,
  hybrid: false,
  employmentTypes: [],
  minSalary: 0,
  publishers: [],
}

const EMPLOYMENT_OPTIONS = ['Full-time', 'Part-time', 'Contract', 'Internship', 'Temporary']
const PUBLISHER_OPTIONS = ['LinkedIn', 'Indeed', 'Glassdoor', 'ZipRecruiter', 'Wellfound']

export default function JobsPage() {
  const reduce = useReducedMotion()
  const [jobs, setJobs] = useState<JobMatch[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [fetchedAt, setFetchedAt] = useState<number | null>(null)
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [sort, setSort] = useState<SortKey>('relevance')
  const [showFilters, setShowFilters] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null)
  const [selectedJob, setSelectedJob] = useState<JobMatch | null>(null)
  const fetchedRef = useRef(false)

  const fetchJobs = useCallback(async (prof: Record<string, unknown>, override = false) => {
    setLoading(true)
    setError(null)
    try {
      if (!override) {
        const cached = loadCachedJobs(prof)
        if (cached && cached.length > 0) {
          setJobs(cached)
          setFetchedAt(Date.now())
          setLoading(false)
          fetchedRef.current = true
          return
        }
      }
      const res = await apiGet<{ matches: JobMatch[]; total: number }>('/jobs/auto-fetch?top_k=30')
      const matches = res.matches || []
      setJobs(matches)
      setFetchedAt(Date.now())
      saveCachedJobs(matches, prof)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
      fetchedRef.current = true
    }
  }, [])

  useEffect(() => {
    if (fetchedRef.current) return
    let active = true
    ;(async () => {
      try {
        const prof = await apiGet<Record<string, unknown>>('/profiles/me')
        if (!active) return
        setProfile(prof)
        await fetchJobs(prof)
      } catch {
        if (active) {
          setError('Complete your profile to get personalized job matches.')
          setLoading(false)
        }
      }
    })()
    return () => { active = false }
  }, [fetchJobs])

  function toggleFilter(key: keyof Filters, value?: string) {
    setFilters((prev) => {
      if (key === 'remote') return { ...prev, remote: !prev.remote, onsite: false, hybrid: false }
      if (key === 'onsite') return { ...prev, onsite: !prev.onsite, remote: false, hybrid: false }
      if (key === 'hybrid') return { ...prev, hybrid: !prev.hybrid, remote: false, onsite: false }
      if (key === 'employmentTypes' && value) {
        const has = prev.employmentTypes.includes(value)
        return { ...prev, employmentTypes: has ? prev.employmentTypes.filter((v) => v !== value) : [...prev.employmentTypes, value] }
      }
      if (key === 'publishers' && value) {
        const has = prev.publishers.includes(value)
        return { ...prev, publishers: has ? prev.publishers.filter((v) => v !== value) : [...prev.publishers, value] }
      }
      return prev
    })
  }

  const activeFilterCount = useMemo(() => {
    let count = 0
    if (filters.remote || filters.onsite || filters.hybrid) count++
    count += filters.employmentTypes.length
    count += filters.publishers.length
    if (filters.minSalary > 0) count++
    return count
  }, [filters])

  const filtered = useMemo(() => {
    let result = [...jobs]

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      result = result.filter(
        (j) =>
          j.title.toLowerCase().includes(q) ||
          j.company.toLowerCase().includes(q) ||
          (j.description || '').toLowerCase().includes(q)
      )
    }

    if (filters.remote || filters.onsite || filters.hybrid) {
      result = result.filter((j) => {
        if (filters.remote) return j.is_remote
        if (filters.onsite) return !j.is_remote
        if (filters.hybrid) return !j.is_remote
        return true
      })
    }

    if (filters.employmentTypes.length > 0) {
      result = result.filter((j) =>
        filters.employmentTypes.some((t) => (j.employment_type || '').toLowerCase().includes(t.toLowerCase()))
      )
    }

    if (filters.publishers.length > 0) {
      result = result.filter((j) =>
        filters.publishers.some((p) => (j.source || '').toLowerCase().includes(p.toLowerCase()))
      )
    }

    if (filters.minSalary > 0) {
      result = result.filter((j) => (j.max_salary || j.min_salary || 0) >= filters.minSalary)
    }

    if (sort === 'salary_high') {
      result.sort((a, b) => (b.max_salary || b.min_salary || 0) - (a.max_salary || a.min_salary || 0))
    } else if (sort === 'salary_low') {
      result.sort((a, b) => (a.min_salary || a.max_salary || 0) - (b.min_salary || b.max_salary || 0))
    } else if (sort === 'recent') {
      result.sort((a, b) => {
        if (!a.posted_at) return 1
        if (!b.posted_at) return -1
        return new Date(b.posted_at).getTime() - new Date(a.posted_at).getTime()
      })
    } else {
      result.sort((a, b) => b.match_score - a.match_score)
    }

    return result
  }, [jobs, searchQuery, filters, sort])

  const savedUrls = useMemo(() => {
    try {
      const raw = localStorage.getItem('margito_saved_urls')
      return raw ? new Set<string>(JSON.parse(raw)) : new Set<string>()
    } catch {
      return new Set<string>()
    }
  }, [])

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
      {/* Header */}
      <motion.div
        initial={reduce ? undefined : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto max-w-2xl text-center"
      >
        <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary-400/25 bg-primary-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-primary-300">
          <Sparkles className="h-3.5 w-3.5" /> Personalized for you
        </span>
        <h1 className="font-display text-4xl font-bold text-ink-fg md:text-5xl">
          Jobs matched to <span className="text-gradient">your profile</span>
        </h1>
        <p className="mx-auto mt-4 max-w-lg text-[15px] leading-relaxed text-ink-muted">
          Automatically matched to your skills, location, and preferences. Filter and sort to find the right fit.
        </p>
      </motion.div>

      {/* Toolbar */}
      <div className="mx-auto mt-8 max-w-5xl">
        {/* Search + controls row */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter results by keyword…"
              className="h-11 w-full rounded-xl border border-border bg-surface-raised pl-10 pr-4 text-sm text-ink-fg placeholder:text-ink-faint outline-none transition-all focus:border-primary-400/60 focus:ring-4 focus:ring-primary-400/10"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowFilters((v) => !v)}
              className={cn(
                'inline-flex h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-all',
                showFilters || activeFilterCount > 0
                  ? 'border-primary-400/40 bg-primary-500/15 text-primary-600 dark:text-primary-300'
                  : 'border-border bg-surface-raised text-ink-muted hover:text-ink-fg'
              )}
            >
              <SlidersHorizontal className="h-4 w-4" />
              Filters
              {activeFilterCount > 0 && (
                <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-primary-500/25 px-1.5 text-[10px] font-bold text-primary-700 dark:text-primary-200">
                  {activeFilterCount}
                </span>
              )}
            </button>
            <div className="relative">
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as SortKey)}
                className="h-11 appearance-none rounded-xl border border-border bg-surface-raised pl-4 pr-9 text-sm font-semibold text-ink-muted outline-none transition-all focus:border-primary-400/60"
              >
                <option value="relevance">Best match</option>
                <option value="salary_high">Salary: high to low</option>
                <option value="salary_low">Salary: low to high</option>
                <option value="recent">Most recent</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
            </div>
          </div>
        </div>

        {/* Filter panel */}
        {showFilters && (
          <motion.div
            initial={reduce ? undefined : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="mt-4 overflow-hidden rounded-2xl border border-border bg-surface-raised p-5"
          >
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {/* Work mode */}
              <div>
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-ink-faint">Work mode</p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { key: 'remote' as const, label: 'Remote', icon: Wifi },
                    { key: 'onsite' as const, label: 'In-office', icon: Building2 },
                    { key: 'hybrid' as const, label: 'Hybrid', icon: MapPin },
                  ].map(({ key, label, icon: Icon }) => (
                    <button
                      key={key}
                      onClick={() => toggleFilter(key)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ring-1 ring-inset',
                        filters[key]
                          ? 'bg-primary-500/15 text-primary-600 ring-primary-400/35 dark:bg-primary-500/20 dark:text-primary-300 dark:ring-primary-400/40'
                          : 'bg-surface ring-border text-ink-muted hover:text-ink-fg'
                      )}
                    >
                      <Icon className="h-3 w-3" /> {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Employment type */}
              <div>
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-ink-faint">Employment</p>
                <div className="flex flex-wrap gap-1.5">
                  {EMPLOYMENT_OPTIONS.map((type) => (
                    <button
                      key={type}
                      onClick={() => toggleFilter('employmentTypes', type)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ring-1 ring-inset',
                        filters.employmentTypes.includes(type)
                          ? 'bg-primary-500/15 text-primary-600 ring-primary-400/35 dark:bg-primary-500/20 dark:text-primary-300 dark:ring-primary-400/40'
                          : 'bg-surface ring-border text-ink-muted hover:text-ink-fg'
                      )}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>

              {/* Source */}
              <div>
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-ink-faint">Source</p>
                <div className="flex flex-wrap gap-1.5">
                  {PUBLISHER_OPTIONS.map((pub) => (
                    <button
                      key={pub}
                      onClick={() => toggleFilter('publishers', pub)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ring-1 ring-inset',
                        filters.publishers.includes(pub)
                          ? 'bg-primary-500/15 text-primary-600 ring-primary-400/35 dark:bg-primary-500/20 dark:text-primary-300 dark:ring-primary-400/40'
                          : 'bg-surface ring-border text-ink-muted hover:text-ink-fg'
                      )}
                    >
                      {pub}
                    </button>
                  ))}
                </div>
              </div>

              {/* Salary minimum */}
              <div>
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-ink-faint">Min salary</p>
                <div className="flex flex-wrap gap-1.5">
                  {[0, 500000, 1000000, 1500000, 2000000, 3000000].map((val) => (
                    <button
                      key={val}
                      onClick={() => setFilters((p) => ({ ...p, minSalary: val }))}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ring-1 ring-inset',
                        filters.minSalary === val
                          ? 'bg-primary-500/15 text-primary-600 ring-primary-400/35 dark:bg-primary-500/20 dark:text-primary-300 dark:ring-primary-400/40'
                          : 'bg-surface ring-border text-ink-muted hover:text-ink-fg'
                      )}
                    >
                      {val === 0 ? 'Any' : `₹${(val / 100000).toFixed(0)}L+`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Clear filters */}
            {activeFilterCount > 0 && (
              <div className="mt-4 flex items-center justify-end">
                <button
                  onClick={() => setFilters(EMPTY_FILTERS)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-soft/80 transition-colors hover:text-rose-soft"
                >
                  <X className="h-3.5 w-3.5" /> Clear all filters
                </button>
              </div>
            )}
          </motion.div>
        )}

        {/* Refresh + cache info */}
        <div className="mt-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {fetchedAt && (
              <p className="text-xs text-ink-faint">
                Loaded {jobs.length} jobs{fetchedAt ? ` · ${new Date(fetchedAt).toLocaleTimeString()}` : ''}
              </p>
            )}
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => profile && fetchJobs(profile, true)}
            disabled={loading}
          >
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <motion.p
          initial={reduce ? undefined : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="mx-auto mt-6 max-w-5xl rounded-xl border border-rose-soft/25 bg-rose-soft/8 px-4 py-3 text-sm text-rose-soft"
        >
          {error}
        </motion.p>
      )}

      {/* Results */}
      <div className="mx-auto mt-8 max-w-5xl">
        {loading ? (
          <LoadingState rows={4} />
        ) : filtered.length > 0 ? (
          <>
            <div className="mb-6 flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-ink-fg">
                {filtered.length} job{filtered.length !== 1 ? 's' : ''}
                {activeFilterCount > 0 && <span className="ml-2 text-sm font-normal text-ink-muted">shown from {jobs.length} in pool</span>}
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {filtered.map((job, idx) => (
                <JobCard
                  key={job.id}
                  job={job}
                  delay={Math.min(idx * 0.04, 0.4)}
                  onClick={setSelectedJob}
                />
              ))}
            </div>
          </>
        ) : (
          <EmptyState
            icon={Briefcase}
            title={jobs.length > 0 ? 'No jobs match your filters' : 'No jobs found yet'}
            description={
              jobs.length > 0
                ? 'Try adjusting your filters or clearing them to see more results.'
                : 'Update your profile skills and location, then hit Refresh to search for matching roles.'
            }
          />
        )}
      </div>
      {/* Detail modal */}
      <JobDetailModal
        job={selectedJob}
        onClose={() => setSelectedJob(null)}
        isSaved={selectedJob ? savedUrls.has(selectedJob.url) : false}
      />
    </div>
  )
}
