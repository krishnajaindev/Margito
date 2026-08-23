'use client'

import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { BookOpen, Check, ChevronDown, Clock, ExternalLink } from 'lucide-react'
import type { RoadmapMilestone } from '../../lib/types'
import Progress from '../ui/progress'
import { SkillChip } from './skill-chip'
import { cn } from '../../lib/utils'

interface RoadmapTimelineProps {
  roleTitle: string
  stages: RoadmapMilestone[]
  percentComplete: number
  completedTitles?: string[]
  onProgressChange?: (completedTitles: string[]) => void
  saving?: boolean
}

export default function RoadmapTimeline({
  roleTitle,
  stages,
  percentComplete,
  completedTitles = [],
  onProgressChange,
  saving = false
}: RoadmapTimelineProps) {
  const reduce = useReducedMotion()
  const [completed, setCompleted] = useState<Set<number>>(
    () => new Set(stages.map((s, i) => (completedTitles.includes(s.title) ? i : -1)).filter((i) => i >= 0))
  )
  const [expanded, setExpanded] = useState<Set<number>>(new Set([0]))
  const [localPct, setLocalPct] = useState(percentComplete)

  const totalItems = stages.reduce((acc, s) => acc + Math.max(1, s.skills.length), 0)
  const completedItems = stages.reduce(
    (acc, s, si) => acc + (completed.has(si) ? Math.max(1, s.skills.length) : 0),
    0
  )

  function toggleStage(idx: number) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

  function toggleComplete(idx: number) {
    const next = new Set(completed)
    if (next.has(idx)) next.delete(idx)
    else next.add(idx)
    setCompleted(next)
    setLocalPct(Math.round((next.size / stages.length) * 1000) / 10)
    if (onProgressChange) {
      onProgressChange(stages.filter((_, i) => next.has(i)).map((s) => s.title))
    }
  }

  return (
    <div>
      <div className="glass-deep sticky top-16 z-20 mb-10 rounded-2xl p-5 shadow-lift sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl border border-primary-400/25 bg-primary-500/12">
              <BookOpen className="h-6 w-6 text-primary-700 dark:text-primary-300" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary-700 dark:text-primary-300">Your roadmap</p>
              <h2 className="font-display text-lg font-bold text-ink-fg">{roleTitle}</h2>
            </div>
          </div>
          <div className="flex items-center gap-3 sm:min-w-[260px]">
            <span className="font-display text-2xl font-bold text-ink-fg">
              {localPct}
              <span className="text-base text-ink-muted">%</span>
            </span>
            <div className="flex-1">
              <Progress value={localPct} color="primary" size="md" />
              <p className="mt-1.5 text-[11px] text-ink-faint">
                {completedItems}/{totalItems} milestones conquered
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="relative space-y-6 before:absolute before:left-[27px] before:top-3 before:h-[calc(100%-24px)] before:w-px before:bg-gradient-to-b before:from-primary-400/40 before:via-border before:to-transparent sm:space-y-7">
        {stages.map((stage, idx) => {
          const isComplete = completed.has(idx)
          const isExpanded = expanded.has(idx)

          return (
            <motion.div
              key={idx}
              initial={reduce ? undefined : { opacity: 0, x: -16 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, margin: '-40px' }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1], delay: idx * 0.06 }}
              className="relative pl-20"
            >
              <button
                onClick={() => toggleStage(idx)}
                aria-expanded={isExpanded}
                className={cn(
                  'absolute left-0 top-1 z-10 flex h-14 w-14 items-center justify-center rounded-2xl border transition-all duration-300',
                  isComplete
                    ? 'border-mint/40 bg-mint/15 shadow-[0_0_0_1px_rgba(52,211,153,0.15)]'
                    : 'border-primary-400/30 bg-surface-raised shadow-glow'
                )}
              >
                <span className="font-display text-sm font-bold text-ink-fg">{idx + 1}</span>
                {isComplete && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-mint">
                    <Check className="h-3 w-3 text-ink-950" />
                  </span>
                )}
              </button>

              <div
                className={cn(
                  'glass overflow-hidden rounded-2xl transition-all duration-300',
                  isExpanded ? 'hover:border-primary-400/20' : 'hover:border-primary-400/30 hover:shadow-glow'
                )}
              >
                <button onClick={() => toggleStage(idx)} className="flex w-full items-center justify-between gap-4 p-5 text-left">
                  <div className="flex items-center gap-3">
                    <div>
                      <h3 className={cn('font-display text-[17px] font-bold transition-colors', isComplete ? 'text-mint' : 'text-ink-fg')}>
                        {stage.title}
                      </h3>
                      <p className="mt-0.5 text-[13px] text-ink-muted">{stage.description}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-raised px-2.5 py-1 text-xs font-medium text-ink-muted ring-1 ring-inset ring-border">
                      <Clock className="h-3.5 w-3.5" /> ~{stage.estimated_hours}h
                    </span>
                    <ChevronDown
                      className={cn('h-5 w-5 text-ink-muted transition-transform duration-300', isExpanded && 'rotate-180')}
                    />
                  </div>
                </button>

                <motion.div
                  initial={false}
                  animate={{ height: isExpanded ? 'auto' : 0, opacity: isExpanded ? 1 : 0 }}
                  transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <div className="border-t border-border px-5 pb-5 pt-4">
                    {stage.skills.length > 0 && (
                      <div className="mb-4 flex flex-wrap gap-1.5">
                        {stage.skills.map((s) => (
                          <SkillChip key={s} label={s} tone="neutral" />
                        ))}
                      </div>
                    )}
                    {stage.resources.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-faint">Resources</p>
                        {stage.resources.map((r, ri) => (
                          <a
                            key={ri}
                            href={r.url}
                            target="_blank"
                            rel="noreferrer"
                            className="group flex items-center gap-2.5 rounded-xl border border-border bg-surface-raised px-3.5 py-2.5 text-sm text-ink-muted transition-all hover:border-primary-400/30 hover:text-ink-fg"
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-cyan-glow/70" />
                            <span className="flex-1 truncate">{r.title ?? r.url}</span>
                            <ExternalLink className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
                          </a>
                        ))}
                      </div>
                    )}
                    <button
                      onClick={() => toggleComplete(idx)}
                      disabled={saving}
                      className={cn(
                        'mt-4 inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-[13px] font-semibold transition-all duration-200 disabled:opacity-60',
                        isComplete
                          ? 'bg-mint/12 text-mint ring-1 ring-inset ring-mint/30'
                          : 'bg-surface-raised text-ink-muted ring-1 ring-inset ring-border hover:text-ink-fg'
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-4.5 w-4.5 items-center justify-center rounded-md border transition-colors',
                          isComplete ? 'border-mint bg-mint' : 'border-border'
                        )}
                      >
                        {isComplete && <Check className="h-3 w-3 text-ink-950" />}
                      </span>
                      {isComplete ? 'Stage complete' : saving ? 'Saving…' : 'Mark stage complete'}
                    </button>
                  </div>
                </motion.div>
              </div>
            </motion.div>
          )
        })}
      </div>
    </div>
  )
}
