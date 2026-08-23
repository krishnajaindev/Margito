'use client'

import { Check } from 'lucide-react'
import { cn } from '../../lib/utils'

export default function MultiSelect({
  options,
  values,
  onChange,
  name,
  columns = 1
}: {
  options: string[]
  values: string[]
  onChange: (values: string[]) => void
  name: string
  columns?: 1 | 2 | 3
}) {
  function toggle(option: string) {
    onChange(values.includes(option) ? values.filter((v) => v !== option) : [...values, option])
  }

  return (
    <div
      role="group"
      aria-label={name}
      className={cn(
        'flex flex-wrap gap-2',
        columns === 3 && 'sm:grid sm:grid-cols-3',
        columns === 2 && 'sm:grid sm:grid-cols-2'
      )}
    >
      {options.map((opt) => {
        const active = values.includes(opt)
        return (
          <button
            key={opt}
            onClick={() => toggle(opt)}
            aria-pressed={active}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-all duration-200',
              active
                ? 'border-primary-400/50 bg-primary-500/12 text-primary-600 dark:text-primary-300'
                : 'border-border bg-surface-raised text-ink-muted hover:border-border hover:text-ink-fg'
            )}
          >
            <span
              className={cn(
                'flex h-4 w-4 items-center justify-center rounded-full border transition-colors',
                active ? 'border-primary-400/60 bg-primary-500/25' : 'border-white/20'
              )}
            >
              {active && <Check className="h-2.5 w-2.5" />}
            </span>
            {opt}
          </button>
        )
      })}
    </div>
  )
}
