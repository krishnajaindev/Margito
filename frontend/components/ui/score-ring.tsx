'use client'

import { motion, useInView, useReducedMotion } from 'framer-motion'
import { useEffect, useRef } from 'react'
import { cn } from '../../lib/utils'

interface ScoreRingProps {
  value: number
  size?: number
  strokeWidth?: number
  label?: string
  sublabel?: string
  color?: 'primary' | 'cyan' | 'mint' | 'amber' | 'rose'
  animate?: boolean
}

const colorMap = {
  primary: '#818cf8',
  cyan: '#22d3ee',
  mint: '#34d399',
  amber: '#fbbf24',
  rose: '#fb7185'
}

export default function ScoreRing({
  value,
  size = 120,
  strokeWidth = 10,
  label,
  sublabel,
  color = 'primary',
  animate = true
}: ScoreRingProps) {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { once: true, margin: '-30px' })
  const reduce = useReducedMotion()
  const clamped = Math.max(0, Math.min(100, value))

  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const progress = reduce || !animate ? clamped : inView ? clamped : 0

  const valueClass = size >= 120 ? 'text-3xl' : size >= 80 ? 'text-xl' : 'text-sm'
  const pctClass = size >= 120 ? 'text-lg' : size >= 80 ? 'text-sm' : 'text-[9px]'
  const labelClass = size >= 90 ? 'text-[11px]' : 'text-[9px]'
  const sublabelClass = size >= 90 ? 'text-[10px]' : 'text-[8px]'

  useEffect(() => {
    if (!reduce && animate && inView) {
      const timer = setTimeout(() => {
        // no-op: we drive via motion initial + animate
      }, 0)
      return () => clearTimeout(timer)
    }
  }, [reduce, animate, inView])

  return (
    <div ref={ref} className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(148,163,184,0.14)"
          strokeWidth={strokeWidth}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={colorMap[color]}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: circumference - (progress / 100) * circumference }}
          transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1], delay: 0.15 }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <motion.span
          initial={{ opacity: 0, scale: 0.85 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.6, duration: 0.4 }}
          className={cn('font-display font-bold text-ink-fg flex items-baseline', valueClass)}
        >
          {Math.round(clamped)}
          <span className={cn('text-ink-muted', pctClass)}>%</span>
        </motion.span>
        {label && <span className={cn('font-medium text-ink-muted', labelClass)}>{label}</span>}
        {sublabel && <span className={cn('text-ink-faint', sublabelClass)}>{sublabel}</span>}
      </div>
    </div>
  )
}
