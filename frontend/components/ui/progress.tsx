'use client'

import { useInView, useReducedMotion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { cn } from '../../lib/utils'

interface ProgressProps {
  value: number
  className?: string
  barClassName?: string
  showLabel?: boolean
  label?: string
  color?: 'primary' | 'cyan' | 'mint' | 'amber' | 'rose'
  size?: 'sm' | 'md' | 'lg'
}

const colorMap = {
  primary: 'from-primary-400 to-primary-600',
  cyan: 'from-cyan-glow to-sky-soft',
  mint: 'from-mint to-emerald-400',
  amber: 'from-amber-soft to-orange-400',
  rose: 'from-rose-soft to-rose-500'
}

const sizeMap = {
  sm: 'h-1.5',
  md: 'h-2.5',
  lg: 'h-3.5'
}

export default function Progress({ value, className, barClassName, showLabel, label, color = 'primary', size = 'md' }: ProgressProps) {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { once: true, margin: '-30px' })
  const reduce = useReducedMotion()
  const clamped = Math.max(0, Math.min(100, value))
  const [width, setWidth] = useState(() => (reduce ? clamped : 0))

  useEffect(() => {
    if (!inView || reduce) return
    const timer = setTimeout(() => setWidth(clamped), 80)
    return () => clearTimeout(timer)
  }, [inView, clamped, reduce])

  return (
    <div className="w-full">
      {(showLabel || label) && (
        <div className="mb-2 flex items-center justify-between">
          {label && <span className="text-[13px] font-medium text-ink-muted">{label}</span>}
          {showLabel && (
            <span className="text-[13px] font-semibold text-ink-fg">{Math.round(clamped)}%</span>
          )}
        </div>
      )}
      <div ref={ref} className={cn('w-full overflow-hidden rounded-full bg-surface-raised', sizeMap[size], className)}>
        <div
          className={cn(
            'h-full rounded-full bg-gradient-to-r transition-[width] duration-[1400ms] ease-[cubic-bezier(0.22,1,0.36,1)]',
            colorMap[color],
            barClassName
          )}
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  )
}
