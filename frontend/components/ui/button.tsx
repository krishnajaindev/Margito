'use client'

import { forwardRef } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { motion, useReducedMotion, type HTMLMotionProps } from 'framer-motion'
import { cn } from '../../lib/utils'

const buttonVariants = cva(
  'relative inline-flex items-center justify-center gap-2 whitespace-nowrap font-semibold outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-primary-400/60 focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950 disabled:pointer-events-none disabled:opacity-50 select-none cursor-pointer',
  {
    variants: {
      variant: {
        primary:
          'text-white bg-gradient-to-b from-primary-400 to-primary-600 shadow-[0_8px_28px_-8px_rgba(99,102,241,0.55)] hover:shadow-[0_10px_36px_-8px_rgba(99,102,241,0.7)]',
        accent:
          'text-ink-950 bg-gradient-to-b from-cyan-glow to-sky-soft shadow-[0_8px_28px_-8px_rgba(34,211,238,0.5)] hover:shadow-[0_10px_36px_-8px_rgba(34,211,238,0.65)]',
        secondary: 'text-ink-fg glass hover:bg-white/10 hover:border-white/20',
        ghost: 'text-ink-muted hover:text-ink-fg hover:bg-surface-raised',
        outline:
          'text-ink-fg border border-border bg-transparent hover:border-primary-400/50 hover:text-primary-600 dark:hover:text-primary-300',
        danger:
          'text-white bg-gradient-to-b from-rose-soft to-rose-600/90 shadow-[0_8px_28px_-8px_rgba(251,113,133,0.5)]'
      },
      size: {
        sm: 'h-9 px-3.5 text-[13px] rounded-lg',
        md: 'h-11 px-5 text-sm rounded-xl',
        lg: 'h-13 px-7 text-[15px] rounded-xl'
      }
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md'
    }
  }
)

export type ButtonProps = Omit<HTMLMotionProps<'button'>, 'ref'> &
  VariantProps<typeof buttonVariants> & {
    loading?: boolean
  }

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, loading, children, disabled, ...props }, ref) => {
    const reduce = useReducedMotion()

    return (
      <motion.button
        ref={ref}
        whileHover={reduce ? undefined : { y: -2 }}
        whileTap={reduce ? undefined : { scale: 0.97 }}
        transition={{ type: 'spring', stiffness: 400, damping: 20 }}
        className={cn(buttonVariants({ variant, size }), className)}
        disabled={disabled || loading}
        {...props}
      >
        {loading && (
          <span
            className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
            aria-hidden
          />
        )}
        {children as React.ReactNode}
      </motion.button>
    )
  }
)

Button.displayName = 'Button'

export { Button, buttonVariants }
