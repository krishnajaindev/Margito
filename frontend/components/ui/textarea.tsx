'use client'

import { forwardRef, useState } from 'react'
import { cn } from '../../lib/utils'

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string
  hint?: React.ReactNode
  error?: string
}

const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, label, hint, error, id, onFocus, onBlur, ...props }, ref) => {
    const [focused, setFocused] = useState(false)

    return (
      <div className="w-full">
        {label && (
          <label htmlFor={id} className="mb-2 block text-[13px] font-medium text-ink-muted">
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={id}
          onFocus={(e) => {
            setFocused(true)
            onFocus?.(e)
          }}
          onBlur={(e) => {
            setFocused(false)
            onBlur?.(e)
          }}
          className={cn(
            'w-full rounded-xl border bg-ink-900/60 px-4 py-3 text-[15px] text-ink-fg placeholder:text-ink-faint/70 outline-none transition-all duration-300',
            'border-white/10 hover:border-white/20',
            focused && 'border-primary-400/60 ring-4 ring-primary-400/10',
            error && 'border-rose-soft/50',
            className
          )}
          {...props}
        />
        {hint && !error && <p className="mt-1.5 text-xs text-ink-faint">{hint}</p>}
        {error && <p className="mt-1.5 text-xs text-rose-soft">{error}</p>}
      </div>
    )
  }
)

Textarea.displayName = 'Textarea'

export { Textarea }
