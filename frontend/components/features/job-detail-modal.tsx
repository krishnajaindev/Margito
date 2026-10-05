'use client'

import { useEffect, useState, useCallback } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import {
  X, ArrowUpRight, Bookmark, ExternalLink, Building2, MapPin,
  Briefcase, Wifi, Clock, Heart,
  CheckCircle2, AlertCircle, Route
} from 'lucide-react'
import type { JobMatch } from '../../lib/types'
import { SkillChip } from './skill-chip'
import ScoreRing from '../ui/score-ring'
import { apiPost, apiDelete } from '../../lib/api-client'

function timeAgo(dateStr: string): string {
  if (!dateStr) return ''
  try {
    const date = new Date(dateStr)
    const now = new Date()
    const days = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24))
    if (days === 0) return 'Today'
    if (days === 1) return 'Yesterday'
    if (days < 7) return `${days}d ago`
    if (days < 30) return `${Math.floor(days / 7)}w ago`
    return `${Math.floor(days / 30)}mo ago`
  } catch { return '' }
}

function publisherBadge(source: string): { label: string; color: string } {
  const s = (source || '').toLowerCase()
  if (s.includes('linkedin')) return { label: 'LinkedIn', color: 'bg-blue-500/15 text-blue-600 ring-blue-500/30 dark:text-blue-300' }
  if (s.includes('indeed')) return { label: 'Indeed', color: 'bg-blue-600/15 text-blue-700 ring-blue-600/30 dark:text-blue-200' }
  if (s.includes('glassdoor')) return { label: 'Glassdoor', color: 'bg-green-500/15 text-green-700 ring-green-500/30 dark:text-green-300' }
  if (s.includes('ziprecruiter')) return { label: 'ZipRecruiter', color: 'bg-purple-500/15 text-purple-700 ring-purple-500/30 dark:text-purple-300' }
  if (s.includes('wellfound') || s.includes('angel')) return { label: 'Wellfound', color: 'bg-orange-500/15 text-orange-700 ring-orange-500/30 dark:text-orange-300' }
  return { label: source || 'Job Board', color: 'bg-surface-raised text-ink-muted ring-border' }
}

function benefitLabel(b: string): string {
  return b.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

const BENEFIT_COLORS: Record<string, string> = {
  health_insurance: 'bg-emerald-500/12 text-emerald-700 ring-emerald-500/25 dark:text-emerald-300',
  dental_coverage: 'bg-sky-500/12 text-sky-700 ring-sky-500/25 dark:text-sky-300',
  vision_coverage: 'bg-violet-500/12 text-violet-700 ring-violet-500/25 dark:text-violet-300',
  paid_time_off: 'bg-amber-500/12 text-amber-700 ring-amber-500/25 dark:text-amber-300',
  flexible_hours: 'bg-cyan-500/12 text-cyan-700 ring-cyan-500/25 dark:text-cyan-300',
  remote_friendly: 'bg-teal-500/12 text-teal-700 ring-teal-500/25 dark:text-teal-300',
  '401k_matching': 'bg-rose-500/12 text-rose-700 ring-rose-500/25 dark:text-rose-300',
  equity: 'bg-indigo-500/12 text-indigo-700 ring-indigo-500/25 dark:text-indigo-300',
}

function CompanyLogo({ logo, company }: { logo?: string; company: string }) {
  const [failed, setFailed] = useState(false)
  if (!logo || failed) {
    const initials = (company || '?').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
    return (
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-border bg-surface-raised font-display text-lg font-bold text-primary-600 dark:text-primary-300">
        {initials}
      </div>
    )
  }
  return (
    <img src={logo} alt={company} className="h-14 w-14 shrink-0 rounded-2xl border border-border bg-surface-raised object-contain p-1" onError={() => setFailed(true)} />
  )
}

interface JobDetailModalProps {
  job: JobMatch | null
  onClose: () => void
  isSaved?: boolean
}

export default function JobDetailModal({ job, onClose, isSaved: initialSaved }: JobDetailModalProps) {
  const reduce = useReducedMotion()
  const [saved, setSaved] = useState(initialSaved ?? false)
  const [saving, setSaving] = useState(false)

  // Re-sync the local toggle when a different job (or a new saved flag) is
  // shown. Done during render instead of in an effect: React 19 rejects
  // synchronous setState inside an effect body.
  const [synced, setSynced] = useState<{ job: JobMatch | null; isSaved?: boolean }>({
    job,
    isSaved: initialSaved,
  })
  if (synced.job !== job || synced.isSaved !== initialSaved) {
    setSynced({ job, isSaved: initialSaved })
    setSaved(initialSaved ?? false)
  }

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
  }, [onClose])

  useEffect(() => {
    if (job) {
      document.addEventListener('keydown', handleKeyDown)
      document.body.style.overflow = 'hidden'
      return () => {
        document.removeEventListener('keydown', handleKeyDown)
        document.body.style.overflow = ''
      }
    }
  }, [job, handleKeyDown])

  async function toggleSave() {
    if (saving || !job) return
    setSaving(true)
    const applyUrl = job.url || '#'
    try {
      if (saved) {
        await apiDelete('/jobs/save', { url: applyUrl })
        setSaved(false)
      } else {
        await apiPost('/jobs/save', {
          job_id: job.id || '',
          title: job.title || '',
          company: job.company || '',
          location: job.location || '',
          url: applyUrl,
          match_score: job.match_score || 0,
          employment_type: job.employment_type || '',
          posted_at: job.posted_at || '',
          source: job.source || '',
          employer_logo: job.employer_logo || '',
          employer_website: job.employer_website || '',
          description: job.description || '',
          salary: job.salary || '',
          is_remote: job.is_remote || false,
          benefits: job.benefits || [],
          matched_skills: job.matched_skills || [],
          missing_skills: job.missing_skills || [],
        })
        setSaved(true)
      }
    } catch { /* silently fail */ } finally { setSaving(false) }
  }

  if (!job) return null

  const ringColor = job.match_score >= 70 ? 'mint' : job.match_score >= 45 ? 'cyan' : 'amber'
  const badge = publisherBadge(job.source || '')
  const timeDisplay = timeAgo(job.posted_at || '')
  const empType = (job.employment_type || '').replace('-', ' ')
  const applyUrl = job.url || '#'

  return (
    <AnimatePresence>
      {job && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
          />

          {/* Panel */}
          <motion.div
            initial={reduce ? undefined : { x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 300 }}
            className="fixed inset-y-0 right-0 z-50 w-full max-w-lg overflow-y-auto border-l border-border bg-surface-overlay backdrop-blur-xl"
          >
            {/* Close button */}
            <button
              onClick={onClose}
              className="absolute right-4 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface-raised text-ink-muted transition-colors hover:text-ink-fg"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="p-6 pt-14">
              {/* Header */}
              <div className="flex items-start gap-4">
                <CompanyLogo logo={job.employer_logo} company={job.company || ''} />
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-xl font-bold leading-tight text-ink-fg">{job.title || 'Untitled Role'}</h2>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="h-3.5 w-3.5" /> {job.company || 'Unknown'}
                    </span>
                    {job.location && (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5" /> {job.location}
                      </span>
                    )}
                  </div>
                </div>
                <ScoreRing value={job.match_score || 0} size={80} strokeWidth={8} sublabel="match" color={ringColor} />
              </div>

              {/* Badges */}
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <span className={`inline-flex items-center rounded-lg px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${badge.color}`}>
                  {badge.label}
                </span>
                {empType && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-surface-raised px-2.5 py-1 text-[11px] font-medium text-ink-muted ring-1 ring-inset ring-border">
                    <Briefcase className="h-3 w-3" /> {empType}
                  </span>
                )}
                {job.is_remote && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-teal-500/12 px-2.5 py-1 text-[11px] font-semibold text-teal-700 ring-1 ring-inset ring-teal-500/25 dark:text-teal-300">
                    <Wifi className="h-3 w-3" /> Remote
                  </span>
                )}
                {job.salary && (
                  <span className="inline-flex items-center rounded-lg bg-emerald-500/12 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-500/25 dark:text-emerald-300">
                    {job.salary}
                  </span>
                )}
                {timeDisplay && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-surface-raised px-2.5 py-1 text-[11px] font-medium text-ink-muted ring-1 ring-inset ring-border">
                    <Clock className="h-3 w-3" /> {timeDisplay}
                  </span>
                )}
              </div>

              {/* Actions */}
              <div className="mt-5 flex items-center gap-2.5">
                <button
                  onClick={toggleSave}
                  disabled={saving}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-raised text-ink-muted transition-all hover:border-primary-400/40 hover:text-primary-600 dark:hover:text-primary-300"
                  aria-label={saved ? 'Unsave' : 'Save'}
                >
                  {saved ? <Heart className="h-4 w-4 fill-rose-400 text-rose-400" /> : <Bookmark className="h-4 w-4" />}
                </button>
                {applyUrl !== '#' ? (
                  <a
                    href={applyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary-500 to-primary-600 text-sm font-semibold text-white shadow-lg shadow-primary-500/20 transition-all hover:from-primary-400 hover:to-primary-500 hover:shadow-primary-500/30"
                  >
                    Apply on {badge.label} <ArrowUpRight className="h-4 w-4" />
                  </a>
                ) : (
                  <div className="inline-flex h-10 flex-1 items-center justify-center rounded-xl bg-surface-raised text-sm font-medium text-ink-faint">
                    No apply link available
                  </div>
                )}
                {job.employer_website && (
                  <a
                    href={job.employer_website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-raised text-ink-muted transition-all hover:border-primary-400/40 hover:text-primary-600 dark:hover:text-primary-300"
                    aria-label="Company website"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                )}
              </div>

              {/* Description */}
              {job.description && (
                <div className="mt-6 border-t border-border pt-5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-faint">About the role</h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-ink-muted/80 whitespace-pre-line">{job.description}</p>
                </div>
              )}

              {/* Skills */}
              {((job.matched_skills || []).length > 0 || (job.missing_skills || []).length > 0) && (
                <div className="mt-6 border-t border-border pt-5 space-y-3">
                  {(job.matched_skills || []).length > 0 && (
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400/70">Skills you have</span>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {job.matched_skills.map((s) => <SkillChip key={s} label={s} tone="match" />)}
                      </div>
                    </div>
                  )}
                  {(job.missing_skills || []).length > 0 && (
                    <div>
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-400/70">Skills to develop</span>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {job.missing_skills.map((s) => <SkillChip key={s} label={s} tone="missing" />)}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Strengths + Gaps + Learning Path */}
              {((job.strengths || []).length > 0 || (job.gaps || []).length > 0 || (job.learning_path || []).length > 0) && (
                <div className="mt-6 border-t border-border pt-5 space-y-4">
                  {(job.strengths || []).length > 0 && (
                    <div>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-400/70">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Strengths
                      </span>
                      <ul className="mt-1.5 space-y-1">
                        {job.strengths!.map((s, i) => (
                          <li key={i} className="text-[13px] text-ink-muted/70 flex items-start gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400/60" /> {s}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {(job.gaps || []).length > 0 && (
                    <div>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-400/70">
                        <AlertCircle className="h-3.5 w-3.5" /> Gaps
                      </span>
                      <ul className="mt-1.5 space-y-1">
                        {job.gaps!.map((g, i) => (
                          <li key={i} className="text-[13px] text-ink-muted/70 flex items-start gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400/60" /> {g}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {(job.learning_path || []).length > 0 && (
                    <div>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-400/70">
                        <Route className="h-3.5 w-3.5" /> Learning Path
                      </span>
                      <ul className="mt-1.5 space-y-1">
                        {job.learning_path!.map((l, i) => (
                          <li key={i} className="text-[13px] text-ink-muted/70 flex items-start gap-2">
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400/60" /> {l}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* Benefits */}
              {(job.benefits || []).length > 0 && (
                <div className="mt-6 border-t border-border pt-5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-faint">Benefits</span>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {job.benefits!.map((b) => (
                      <span
                        key={b}
                        className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-medium ring-1 ring-inset ${BENEFIT_COLORS[b] || 'bg-surface-raised text-ink-muted ring-border'}`}
                      >
                        {benefitLabel(b)}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Explanation */}
              {job.explanation && (
                <p className="mt-5 text-[13px] leading-relaxed text-ink-muted/60 border-t border-border pt-4">{job.explanation}</p>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
