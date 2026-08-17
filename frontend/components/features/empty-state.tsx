'use client'

import { motion, useReducedMotion } from 'framer-motion'
import { type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

interface EmptyStateProps {
  icon: LucideIcon
  title: string
  description: string
  action?: ReactNode
  className?: string
}

export default function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  const reduce = useReducedMotion()

  return (
    <motion.div
      initial={reduce ? undefined : { opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        'glass relative overflow-hidden rounded-3xl px-8 py-16 text-center',
        className
      )}
    >
      <div
        aria-hidden
        className="absolute left-1/2 top-0 h-40 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary-500/20 blur-[70px]"
      />
      <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-primary-400/25 bg-primary-500/12 shadow-glow">
        <Icon className="h-7 w-7 text-primary-300" />
      </div>
      <h3 className="relative mt-6 font-display text-xl font-bold text-ink-fg">{title}</h3>
      <p className="relative mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-muted">{description}</p>
      {action && <div className="relative mt-7">{action}</div>}
    </motion.div>
  )
}
