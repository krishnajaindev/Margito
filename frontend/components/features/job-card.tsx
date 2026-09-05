'use client'

import { motion, useReducedMotion } from 'framer-motion'
import { Building2, MapPin, Briefcase, Wifi, Clock } from 'lucide-react'
import type { JobMatch } from '../../lib/types'
import { SkillChip } from './skill-chip'
import ScoreRing from '../ui/score-ring'
import { useState } from 'react'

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
  if (s.includes('linkedin')) return { label: 'LinkedIn', color: 'bg-blue-500/15 text-blue-600 ring-blue-500/30 dark:text-blue-300' }
  if (s.includes('indeed')) return { label: 'Indeed', color: 'bg-blue-600/15 text-blue-700 ring-blue-600/30 dark:text-blue-200' }
  if (s.includes('glassdoor')) return { label: 'Glassdoor', color: 'bg-green-500/15 text-green-700 ring-green-500/30 dark:text-green-300' }
  if (s.includes('ziprecruiter')) return { label: 'ZipRecruiter', color: 'bg-purple-500/15 text-purple-700 ring-purple-500/30 dark:text-purple-300' }
  if (s.includes('wellfound') || s.includes('angel')) return { label: 'Wellfound', color: 'bg-orange-500/15 text-orange-700 ring-orange-500/30 dark:text-orange-300' }
  if (s.includes('github')) return { label: 'GitHub', color: 'bg-zinc-400/15 text-zinc-700 ring-zinc-400/30 dark:text-zinc-300' }
  return { label: source || 'Job Board', color: 'bg-surface-raised text-ink-muted ring-border' }
}

function CompanyLogo({ logo, company }: { logo?: string; company: string }) {
  const [failed, setFailed] = useState(false)
  if (!logo || failed) {
    const initials = (company || '?').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase()
    return (
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-raised text-xs font-bold text-primary-600 dark:text-primary-300">
        {initials}
      </div>
    )
  }
  return (
    <img
      src={logo}
      alt={company}
      className="h-10 w-10 shrink-0 rounded-xl border border-border bg-surface-raised object-contain p-0.5"
      onError={() => setFailed(true)}
    />
  )
}

export default function JobCard({ job, delay = 0, onClick }: { job: JobMatch; delay?: number; onClick?: (job: JobMatch) => void }) {
  const reduce = useReducedMotion()
  const ringColor = job.match_score >= 70 ? 'mint' : job.match_score >= 45 ? 'cyan' : 'amber'
  const badge = publisherBadge(job.source || '')
  const timeDisplay = timeAgo(job.posted_at || '')
  const empType = (job.employment_type || '').replace('-', ' ')
  const matchedSkills = (job.matched_skills || []).slice(0, 3)
  const missingCount = (job.missing_skills || []).length

  return (
    <motion.article
      initial={reduce ? undefined : { opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1], delay }}
      onClick={() => onClick?.(job)}
      className="glass group cursor-pointer overflow-hidden rounded-2xl p-5 transition-all duration-300 hover:-translate-y-1 hover:border-primary-400/25 hover:shadow-glow"
    >
      {/* Top: Logo + Title + Score */}
      <div className="flex items-start gap-3.5">
        <CompanyLogo logo={job.employer_logo} company={job.company || ''} />
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-[15px] font-bold leading-snug text-ink-fg line-clamp-2">{job.title || 'Untitled Role'}</h3>
          <div className="mt-1 flex items-center gap-2 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1 truncate">
              <Building2 className="h-3 w-3 shrink-0" /> {job.company || 'Unknown'}
            </span>
            {job.location && (
              <>
                <span className="text-ink-faint">·</span>
                <span className="inline-flex items-center gap-1 truncate">
                  <MapPin className="h-3 w-3 shrink-0" /> {job.location}
                </span>
              </>
            )}
          </div>
        </div>
        <ScoreRing value={job.match_score || 0} size={60} strokeWidth={6} sublabel="match" color={ringColor} />
      </div>

      {/* Badges */}
      <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
        <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${badge.color}`}>
          {badge.label}
        </span>
        {empType && (
          <span className="inline-flex items-center gap-1 rounded-md bg-surface-raised px-2 py-0.5 text-[10px] font-medium text-ink-muted ring-1 ring-inset ring-border">
            <Briefcase className="h-2.5 w-2.5" /> {empType}
          </span>
        )}
        {job.is_remote && (
          <span className="inline-flex items-center gap-1 rounded-md bg-teal-500/12 px-2 py-0.5 text-[10px] font-semibold text-teal-700 ring-1 ring-inset ring-teal-500/25 dark:text-teal-300">
            <Wifi className="h-2.5 w-2.5" /> Remote
          </span>
        )}
        {job.salary && (
          <span className="inline-flex items-center rounded-md bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-500/25 dark:text-emerald-300">
            {job.salary}
          </span>
        )}
        {timeDisplay && (
          <span className="inline-flex items-center gap-1 rounded-md bg-surface-raised px-2 py-0.5 text-[10px] font-medium text-ink-muted ring-1 ring-inset ring-border">
            <Clock className="h-2.5 w-2.5" /> {timeDisplay}
          </span>
        )}
      </div>

      {/* Skills */}
      {(matchedSkills.length > 0 || missingCount > 0) && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {matchedSkills.map((s) => (
            <SkillChip key={s} label={s} tone="match" />
          ))}
          {missingCount > 0 && (
            <span className="text-[10px] font-medium text-ink-faint">+{missingCount} gap{missingCount !== 1 ? 's' : ''}</span>
          )}
        </div>
      )}
    </motion.article>
  )
}
