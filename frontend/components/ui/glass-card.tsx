'use client'

import { forwardRef } from 'react'
import { motion, useReducedMotion, type HTMLMotionProps } from 'framer-motion'
import { cn } from '../../lib/utils'

export type GlassCardProps = Omit<HTMLMotionProps<'div'>, 'ref'> & {
  hover?: boolean
  glow?: 'none' | 'indigo' | 'cyan' | 'mint'
  padded?: boolean
  delay?: number
}

const glowMap = {
  none: '',
  indigo: 'hover:shadow-glow hover:border-primary-400/30',
  cyan: 'hover:shadow-glow-cyan hover:border-cyan-glow/30',
  mint: 'hover:shadow-[0_0_0_1px_rgba(52,211,153,0.14),0_8px_32px_-8px_rgba(52,211,153,0.28)] hover:border-mint/30'
}

const GlassCard = forwardRef<HTMLDivElement, GlassCardProps>(
  ({ className, hover = false, glow = 'indigo', padded = true, delay = 0, children, ...props }, ref) => {
    const reduce = useReducedMotion()

    return (
      <motion.div
        ref={ref}
        initial={reduce ? undefined : { opacity: 0, y: 20, scale: 0.99 }}
        whileInView={{ opacity: 1, y: 0, scale: 1 }}
        viewport={{ once: true, margin: '-40px' }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1], delay }}
        className={cn(
          'glass rounded-2xl',
          padded && 'p-6',
          hover && 'transition-all duration-300 hover:-translate-y-1.5',
          hover && glowMap[glow],
          className
        )}
        {...props}
      >
        {children}
      </motion.div>
    )
  }
)

GlassCard.displayName = 'GlassCard'

export { GlassCard }
