'use client'

import { motion, useReducedMotion } from 'framer-motion'
import { Lightbulb, Sparkles } from 'lucide-react'

export default function SuggestionList({ suggestions }: { suggestions: string[] }) {
  const reduce = useReducedMotion()

  if (suggestions.length === 0) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-mint/25 bg-mint/8 p-5 text-sm text-mint">
        <Sparkles className="h-5 w-5 shrink-0" />
        Excellent work — no critical improvements detected.
      </div>
    )
  }

  return (
    <motion.div
      initial={reduce ? undefined : { opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      className="glass rounded-3xl p-7 sm:p-8"
    >
      <div className="mb-5 flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-soft/25 bg-amber-soft/10">
          <Lightbulb className="h-5 w-5 text-amber-soft" />
        </span>
        <div>
          <h3 className="font-display text-lg font-bold text-ink-fg">Recommended fixes</h3>
          <p className="text-[13px] text-ink-muted">Turn these into your competitive edge</p>
        </div>
      </div>

      <ul className="space-y-3">
        {suggestions.map((s, i) => (
          <motion.li
            key={i}
            initial={reduce ? undefined : { opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.1 + i * 0.08, duration: 0.4 }}
            className="flex items-start gap-3 rounded-xl border border-white/8 bg-white/3 px-4 py-3.5"
          >
            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-500/15 font-display text-[11px] font-bold text-primary-300">
              {i + 1}
            </span>
            <p className="text-sm leading-relaxed text-ink-muted">{s}</p>
          </motion.li>
        ))}
      </ul>
    </motion.div>
  )
}
