'use client'

import { useEffect, useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Briefcase, RefreshCw, SlidersHorizontal, Target } from 'lucide-react'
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

export default function JobsPage() {
  const reduce = useReducedMotion()
  const [profileText, setProfileText] = useState('')
  const [loading, setLoading] = useState(false)
  const [initialLoading, setInitialLoading] = useState(true)
  const [matches, setMatches] = useState<JobMatch[]>([])
  const [error, setError] = useState<string | null>(null)
  const [hasSearched, setHasSearched] = useState(false)
  const [threshold, setThreshold] = useState(0)

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const res = await apiGet<{ matches: JobMatch[] }>('/jobs/me')
        if (active) {
          setMatches(res.matches || [])
          setHasSearched(true)
        }
      } catch {
        /* no profile yet — manual input below */
      } finally {
        if (active) setInitialLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [])

  async function handleMatch(e: React.FormEvent) {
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

  const filtered = useMemo(
    () => matches.filter((m) => m.match_score >= threshold),
    [matches, threshold]
  )

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
      <motion.div
        initial={reduce ? undefined : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto max-w-2xl text-center"
      >
        <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary-400/25 bg-primary-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-primary-300">
          <Briefcase className="h-3.5 w-3.5" /> Semantic job matching
        </span>
        <h1 className="font-display text-4xl font-bold text-ink-fg md:text-5xl">
          Jobs that <span className="text-gradient">understand you</span>
        </h1>
        <p className="mx-auto mt-4 max-w-lg text-[15px] leading-relaxed text-ink-muted">
          Describe your profile — skills, tools, experience — and get roles ranked by true semantic fit, not keyword luck.
        </p>
      </motion.div>

      <motion.form
        onSubmit={handleMatch}
        initial={reduce ? undefined : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
        className="glass-deep relative mx-auto mt-10 overflow-hidden rounded-3xl p-6 shadow-lift sm:p-7"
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
        ) : matches.length > 0 ? (
          <>
            <div className="mb-8 flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-ink-fg">
                {filtered.length} of {matches.length} roles match your profile
              </h2>
            </div>
            {filtered.length > 0 ? (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
                {filtered.map((job, idx) => (
                  <JobCard key={job.id} job={job} delay={idx * 0.05} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={SlidersHorizontal}
                title="Nothing above this threshold"
                description="Try lowering the match threshold to see more roles, or refine your profile summary."
              />
            )}
          </>
        ) : hasSearched ? (
          <EmptyState
            icon={Briefcase}
            title="No jobs found"
            description="We couldn't find matching roles. Try a broader profile summary with common skills like Python, React or SQL."
          />
        ) : null}
      </div>
    </div>
  )
}

