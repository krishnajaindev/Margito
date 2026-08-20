'use client'

import { motion, useReducedMotion } from 'framer-motion'
import { ArrowUpRight, Bookmark, Building2, MapPin, Clock, Briefcase, ExternalLink, DollarSign, Wifi, Heart } from 'lucide-react'
import type { JobMatch } from '../../lib/types'
import { SkillChip } from './skill-chip'
import ScoreRing from '../ui/score-ring'
import { useState } from 'react'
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
  } catch {
    return ''
  }
}

function publisherBadge(source: string): { label: string; color: string } {
  const s = (source || '').toLowerCase()
  if (s.includes('linkedin')) return { label: 'LinkedIn', color: 'bg-blue-500/15 text-blue-300 ring-blue-500/30' }
  if (s.includes('indeed')) return { label: 'Indeed', color: 'bg-blue-600/15 text-blue-200 ring-blue-600/30' }
  if (s.includes('glassdoor')) return { label: 'Glassdoor', color: 'bg-green-500/15 text-green-300 ring-green-500/30' }
  if (s.includes('ziprecruiter')) return { label: 'ZipRecruiter', color: 'bg-purple-500/15 text-purple-300 ring-purple-500/30' }
  if (s.includes('wellfound') || s.includes('angel')) return { label: 'Wellfound', color: 'bg-orange-500/15 text-orange-300 ring-orange-500/30' }
  if (s.includes('github')) return { label: 'GitHub', color: 'bg-zinc-400/15 text-zinc-300 ring-zinc-400/30' }
  return { label: source || 'Job Board', color: 'bg-white/10 text-ink-muted ring-white/15' }
}

function benefitLabel(b: string): string {
  return b.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

const BENEFIT_COLORS: Record<string, string> = {
  health_insurance: 'bg-emerald-500/12 text-emerald-300 ring-emerald-500/25',
  dental_coverage: 'bg-sky-500/12 text-sky-300 ring-sky-500/25',
  vision_coverage: 'bg-violet-500/12 text-violet-300 ring-violet-500/25',
  paid_time_off: 'bg-amber-500/12 text-amber-300 ring-amber-500/25',
  flexible_hours: 'bg-cyan-500/12 text-cyan-300 ring-cyan-500/25',
  remote_friendly: 'bg-teal-500/12 text-teal-300 ring-teal-500/25',
  '401k_matching': 'bg-rose-500/12 text-rose-300 ring-rose-500/25',
  equity: 'bg-indigo-500/12 text-indigo-300 ring-indigo-500/25',
}

function CompanyLogo({ logo, company }: { logo?: string; company: string }) {
  const [failed, setFailed] = useState(false)

  if (!logo || failed) {
    const initials = (company || '?')
      .split(' ')
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase()
    return (
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-gradient-to-br from-white/8 to-white/2 font-display text-sm font-bold text-primary-300">
        {initials}
      </div>
    )
  }

  return (
    <img
      src={logo}
      alt={company}
      className="h-12 w-12 shrink-0 rounded-xl border border-white/10 bg-white/5 object-contain p-1"
      onError={() => setFailed(true)}
    />
  )
}

export default function JobCard({ job, delay = 0, isSaved: initialSaved }: { job: JobMatch; delay?: number; isSaved?: boolean }) {
  const reduce = useReducedMotion()
  const [saved, setSaved] = useState(initialSaved ?? false)
  const [saving, setSaving] = useState(false)
  const [expanded, setExpanded] = useState(false)

  const ringColor = job.match_score >= 70 ? 'mint' : job.match_score >= 45 ? 'cyan' : 'amber'
  const badge = publisherBadge(job.source || '')
  const timeDisplay = timeAgo(job.posted_at || '')
  const empType = (job.employment_type || '').replace('-', ' ')
  const benefits = (job.benefits || []).slice(0, expanded ? undefined : 3)
  const descPreview = (job.description || '').slice(0, 280)
  const hasMoreDesc = (job.description || '').length > 280
  const applyUrl = job.url || '#'
  const companyWebsite = job.employer_website || ''

  async function toggleSave() {
    if (saving) return
    setSaving(true)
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
          employer_website: companyWebsite,
          description: job.description || '',
          salary: job.salary || '',
          is_remote: job.is_remote || false,
          benefits: job.benefits || [],
          matched_skills: job.matched_skills || [],
          missing_skills: job.missing_skills || [],
        })
        setSaved(true)
      }
    } catch {
      /* silently fail */
    } finally {
      setSaving(false)
    }
  }

  return (
    <motion.article
      initial={reduce ? undefined : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1], delay }}
      className="glass group relative overflow-hidden rounded-2xl p-6 transition-all duration-300 hover:-translate-y-1.5 hover:border-primary-400/25 hover:shadow-glow"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <CompanyLogo logo={job.employer_logo} company={job.company || ''} />
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold text-ink-fg leading-tight">{job.title || 'Untitled Role'}</h3>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 shrink-0" /> {job.company || 'Unknown'}
              </span>
              {job.location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 shrink-0" /> {job.location}
                </span>
              )}
            </div>
          </div>
        </div>
        <ScoreRing value={job.match_score || 0} size={72} strokeWidth={7} sublabel="match" color={ringColor} />
      </div>

      {/* Meta badges row */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className={`inline-flex items-center rounded-lg px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${badge.color}`}>
          {badge.label}
        </span>
        {empType && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-white/6 px-2.5 py-1 text-[11px] font-medium text-ink-muted ring-1 ring-inset ring-white/8">
            <Briefcase className="h-3 w-3" /> {empType}
          </span>
        )}
        {job.is_remote && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-teal-500/12 px-2.5 py-1 text-[11px] font-semibold text-teal-300 ring-1 ring-inset ring-teal-500/25">
            <Wifi className="h-3 w-3" /> Remote
          </span>
        )}
        {job.salary && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/12 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 ring-1 ring-inset ring-emerald-500/25">
            <DollarSign className="h-3 w-3" /> {job.salary}
          </span>
        )}
        {timeDisplay && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-white/6 px-2.5 py-1 text-[11px] font-medium text-ink-muted ring-1 ring-inset ring-white/8">
            <Clock className="h-3 w-3" /> {timeDisplay}
          </span>
        )}
      </div>

      {/* Description preview */}
      {descPreview && (
        <div className="mt-4 border-t border-white/8 pt-4">
          <p className="text-[13px] leading-relaxed text-ink-muted/80">
            {descPreview}{hasMoreDesc ? '…' : ''}
          </p>
          {hasMoreDesc && (
            <button
              onClick={() => setExpanded((v) => !v)}
              className="mt-1 text-[12px] font-medium text-primary-300 hover:text-primary-200 transition-colors"
            >
              {expanded ? 'Show less' : 'Read more'}
            </button>
          )}
        </div>
      )}

      {/* Expanded full description */}
      {expanded && job.description && (
        <div className="mt-2 rounded-xl bg-white/3 p-4 text-[13px] leading-relaxed text-ink-muted/80">
          {job.description}
        </div>
      )}

      {/* Skills */}
      <div className="mt-4 space-y-2.5 border-t border-white/8 pt-4">
        {(job.matched_skills || []).length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-400/70">Match</span>
            {job.matched_skills.map((s) => (
              <SkillChip key={s} label={s} tone="match" />
            ))}
          </div>
        )}
        {(job.missing_skills || []).length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-amber-400/70">Gap</span>
            {(job.missing_skills || []).slice(0, expanded ? undefined : 4).map((s) => (
              <SkillChip key={s} label={s} tone="missing" />
            ))}
            {!expanded && (job.missing_skills || []).length > 4 && (
              <button
                onClick={() => setExpanded(true)}
                className="text-[11px] text-ink-faint hover:text-ink-muted transition-colors"
              >
                +{(job.missing_skills || []).length - 4} more
              </button>
            )}
          </div>
        )}
      </div>

      {/* Benefits */}
      {benefits.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {benefits.map((b) => (
            <span
              key={b}
              className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-medium ring-1 ring-inset ${BENEFIT_COLORS[b] || 'bg-white/6 text-ink-muted ring-white/8'}`}
            >
              {benefitLabel(b)}
            </span>
          ))}
          {!expanded && (job.benefits || []).length > 3 && (
            <button
              onClick={() => setExpanded(true)}
              className="text-[10px] text-ink-faint hover:text-ink-muted transition-colors"
            >
              +{(job.benefits || []).length - 3} more
            </button>
          )}
        </div>
      )}

      {/* Explanation */}
      {job.explanation && (
        <p className="mt-3 text-[13px] leading-relaxed text-ink-muted/80">{job.explanation}</p>
      )}

      {/* Strengths + Gaps + Learning Path (expanded only) */}
      {expanded && (
        <div className="mt-3 space-y-2.5 border-t border-white/8 pt-3">
          {(job.strengths || []).length > 0 && (
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400/70">Strengths</span>
              <ul className="mt-1 space-y-0.5">
                {job.strengths!.map((s, i) => (
                  <li key={i} className="text-[12px] text-ink-muted/70 flex items-start gap-1.5">
                    <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400/60" />
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(job.gaps || []).length > 0 && (
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-400/70">Gaps</span>
              <ul className="mt-1 space-y-0.5">
                {job.gaps!.map((g, i) => (
                  <li key={i} className="text-[12px] text-ink-muted/70 flex items-start gap-1.5">
                    <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400/60" />
                    {g}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(job.learning_path || []).length > 0 && (
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-400/70">Learning Path</span>
              <ul className="mt-1 space-y-0.5">
                {job.learning_path!.map((l, i) => (
                  <li key={i} className="text-[12px] text-ink-muted/70 flex items-start gap-1.5">
                    <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400/60" />
                    {l}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Actions */}
      <div className="mt-5 flex items-center gap-2.5">
        <button
          onClick={toggleSave}
          disabled={saving}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/4 text-ink-muted transition-all hover:border-primary-400/40 hover:text-primary-200"
          aria-label={saved ? 'Remove from saved jobs' : 'Save job'}
        >
          {saved ? (
            <Heart className="h-4 w-4 fill-rose-400 text-rose-400" />
          ) : (
            <Bookmark className="h-4 w-4" />
          )}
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
          <div className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-white/5 text-sm font-medium text-ink-faint">
            No apply link available
          </div>
        )}
        {companyWebsite && (
          <a
            href={companyWebsite}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/4 text-ink-muted transition-all hover:border-primary-400/40 hover:text-primary-200"
            aria-label="Visit company website"
          >
            <ExternalLink className="h-4 w-4" />
          </a>
        )}
      </div>
    </motion.article>
  )
}
