'use client'

import { motion, useReducedMotion } from 'framer-motion'
import type { ResumeAnalysis } from '../../lib/types'
import Progress from '../ui/progress'
import ScoreRing from '../ui/score-ring'

const SUB_SCORE_META: {
  key: keyof ResumeAnalysis['sub_scores']
  label: string
  color: 'primary' | 'cyan' | 'mint' | 'amber' | 'rose'
}[] = [
  { key: 'keyword_match', label: 'Keyword match', color: 'primary' },
  { key: 'formatting_parseability', label: 'Formatting & parseability', color: 'cyan' },
  { key: 'section_completeness', label: 'Section completeness', color: 'mint' },
  { key: 'action_verb_usage', label: 'Action verb usage', color: 'amber' },
  { key: 'quantified_impact', label: 'Quantified impact', color: 'rose' }
]

export default function ScoreBreakdown({ analysis }: { analysis: ResumeAnalysis }) {
  const reduce = useReducedMotion()

  const overallColor = analysis.ats_score >= 75 ? 'mint' : analysis.ats_score >= 50 ? 'primary' : 'rose'

  return (
    <motion.div
      initial={reduce ? undefined : { opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      className="glass relative overflow-hidden rounded-3xl p-7 sm:p-8"
    >
      <div
        aria-hidden
        className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-primary-500/15 blur-[80px]"
      />
      <div className="relative flex flex-col items-center gap-8 md:flex-row md:items-start">
        <ScoreRing
          value={analysis.ats_score}
          size={150}
          strokeWidth={12}
          label="ATS Score"
          color={overallColor}
        />

        <div className="flex-1 space-y-5">
          {SUB_SCORE_META.map((meta) => {
            const value = analysis.sub_scores[meta.key]
            return (
              <div key={meta.key}>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[13px] font-medium text-ink-muted">{meta.label}</span>
                  <span className="font-display text-sm font-bold text-ink-fg">{Math.round(value)}</span>
                </div>
                <Progress value={value} color={meta.color} size="sm" />
              </div>
            )
          })}
        </div>
      </div>
    </motion.div>
  )
}
