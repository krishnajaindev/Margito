'use client'

import { Pin, PinOff, Target } from 'lucide-react'
import ScoreRing from '../ui/score-ring'
import { SkillChip } from './skill-chip'
import { motion, useReducedMotion } from 'framer-motion'
import { cn } from '../../lib/utils'

interface RoleCardProps {
  title: string
  fitScore: number
  explanation: string
  matched: string[]
  missing: string[]
  pinned: boolean
  onPin: () => void
  rank?: number
  delay?: number
}

export default function RoleCard({
  title,
  fitScore,
  explanation,
  matched,
  missing,
  pinned,
  onPin,
  rank,
  delay = 0
}: RoleCardProps) {
  const reduce = useReducedMotion()

  const ringColor = fitScore >= 80 ? 'mint' : fitScore >= 60 ? 'primary' : 'amber'

  return (
    <motion.article
      initial={reduce ? undefined : { opacity: 0, y: 24, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1], delay }}
      className={cn(
        'glass group relative flex flex-col overflow-hidden rounded-2xl p-6 transition-all duration-300 hover:-translate-y-1.5 sm:p-7',
        pinned
          ? 'border-primary-400/40 shadow-glow'
          : 'hover:border-primary-400/25 hover:shadow-glow'
      )}
    >
      <div
        aria-hidden
        className={cn(
          'absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary-400/50 to-transparent opacity-0 transition-opacity duration-500',
          (pinned || !reduce) && 'group-hover:opacity-100'
        )}
      />

      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {rank !== undefined && (
              <span className="font-display text-xs font-bold text-ink-faint">
                {String(rank + 1).padStart(2, '0')}
              </span>
            )}
            {pinned && (
              <span className="inline-flex items-center gap-1 rounded-full bg-mint/12 px-2 py-0.5 text-[11px] font-semibold text-mint ring-1 ring-inset ring-mint/30">
                <Target className="h-3 w-3" /> Target role
              </span>
            )}
          </div>
          <h3 className="mt-2 font-display text-xl font-bold text-ink-fg">{title}</h3>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">{explanation}</p>
        </div>
        <ScoreRing value={fitScore} size={92} strokeWidth={8} sublabel="fit" color={ringColor} />
      </div>

      <div className="mt-5 space-y-3 border-t border-border pt-5">
        {matched.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-medium text-ink-faint">You have</span>
            {matched.slice(0, 8).map((s) => (
              <SkillChip key={s} label={s} tone="match" />
            ))}
          </div>
        )}
        {missing.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-medium text-ink-faint">To grow</span>
            {missing.slice(0, 8).map((s) => (
              <SkillChip key={s} label={s} tone="missing" />
            ))}
          </div>
        )}
      </div>

      <button
        onClick={onPin}
        className={cn(
          'mt-5 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition-all duration-200',
          pinned
            ? 'border-mint/30 bg-mint/10 text-mint hover:bg-mint/15'
            : 'border-border bg-surface-raised text-ink-muted hover:border-primary-400/40 hover:text-primary-600 dark:hover:text-primary-300'
        )}
      >
        {pinned ? (
          <>
            <PinOff className="h-4 w-4" /> Unpin target
          </>
        ) : (
          <>
            <Pin className="h-4 w-4" /> Set as target role
          </>
        )}
      </button>
    </motion.article>
  )
}
