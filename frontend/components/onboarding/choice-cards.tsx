'use client'

import { Check } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '../../lib/utils'

export interface ChoiceOption {
  value: string
  label: string
  description?: string
  icon?: LucideIcon
}

export default function ChoiceCards({
  options,
  value,
  onChange,
  name,
  columns = 2
}: {
  options: ChoiceOption[]
  value: string | null
  onChange: (value: string) => void
  name: string
  columns?: 1 | 2
}) {
  return (
    <div
      role="radiogroup"
      aria-label={name}
      className={cn('grid gap-2.5', columns === 2 ? 'sm:grid-cols-2' : 'grid-cols-1')}
    >
      {options.map((opt) => {
        const active = value === opt.value
        const Icon = opt.icon
        return (
          <button
            key={opt.value}
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              'group relative flex items-start gap-3 rounded-xl border px-4 py-3.5 text-left transition-all duration-200',
              active
                ? 'border-primary-400/50 bg-primary-500/12 shadow-glow'
                : 'border-border bg-surface-raised hover:border-border'
            )}
          >
            {Icon && (
              <Icon
                className={cn(
                  'mt-0.5 h-5 w-5 shrink-0',
                  active ? 'text-primary-700 dark:text-primary-300' : 'text-ink-faint group-hover:text-ink-muted'
                )}
              />
            )}
            <span className="flex-1">
              <span className={cn('block text-sm font-semibold', active ? 'text-ink-fg' : 'text-ink-muted group-hover:text-ink-fg')}>
                {opt.label}
              </span>
              {opt.description && (
                <span className="mt-0.5 block text-[12.5px] font-normal leading-relaxed text-ink-faint">
                  {opt.description}
                </span>
              )}
            </span>
            <span
              className={cn(
                'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-all',
                active
                  ? 'border-primary-400/60 bg-primary-500/20 text-primary-600 dark:text-primary-300'
                  : 'border-border text-transparent'
              )}
            >
              <Check className="h-3.5 w-3.5" />
            </span>
          </button>
        )
      })}
    </div>
  )
}
