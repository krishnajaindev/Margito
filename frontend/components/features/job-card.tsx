'use client'

import { motion, useReducedMotion } from 'framer-motion'
import { ArrowUpRight, Bookmark, Building2, MapPin } from 'lucide-react'
import type { JobMatch } from '../../lib/types'
import { SkillChip } from './skill-chip'
import ScoreRing from '../ui/score-ring'
import { useState } from 'react'

export default function JobCard({ job, delay = 0 }: { job: JobMatch; delay?: number }) {
  const reduce = useReducedMotion()
  const [saved, setSaved] = useState(false)

  const ringColor = job.match_score >= 70 ? 'mint' : job.match_score >= 45 ? 'cyan' : 'amber'
  const initials = (job.company || '?')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <motion.article
      initial={reduce ? undefined : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1], delay }}
      className="glass group relative overflow-hidden rounded-2xl p-6 transition-all duration-300 hover:-translate-y-1.5 hover:border-primary-400/25 hover:shadow-glow"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-gradient-to-br from-white/8 to-white/2 font-display text-sm font-bold text-primary-300">
            {initials}
          </div>
          <div>
            <h3 className="font-display text-lg font-bold text-ink-fg">{job.title}</h3>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5" /> {job.company}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" /> {job.location}
              </span>
            </div>
          </div>
        </div>
        <ScoreRing value={job.match_score} size={72} strokeWidth={7} sublabel="match" color={ringColor} />
      </div>

      <div className="mt-5 space-y-3 border-t border-white/8 pt-4">
        {job.matched_skills.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-medium text-ink-faint">Match</span>
            {job.matched_skills.map((s) => (
              <SkillChip key={s} label={s} tone="match" />
            ))}
          </div>
        )}
        {job.missing_skills.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-medium text-ink-faint">Gap</span>
            {job.missing_skills.map((s) => (
              <SkillChip key={s} label={s} tone="missing" />
            ))}
          </div>
        )}
      </div>

      <div className="mt-5 flex items-center gap-2.5">
        <button
          onClick={() => setSaved((v) => !v)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/4 text-ink-muted transition-all hover:border-primary-400/40 hover:text-primary-200"
          aria-label={saved ? 'Remove from saved jobs' : 'Save job'}
        >
          <Bookmark className={`h-4.5 w-4.5 transition-colors ${saved ? 'fill-primary-400 text-primary-400' : ''}`} />
        </button>
        <a
          href={job.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-primary-400/30 bg-primary-500/10 text-sm font-semibold text-primary-200 transition-all hover:bg-primary-500/20"
        >
          Apply externally <ArrowUpRight className="h-4 w-4" />
        </a>
      </div>
    </motion.article>
  )
}
