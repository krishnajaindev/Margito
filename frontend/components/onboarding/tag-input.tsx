'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Plus, X } from 'lucide-react'
import { cn } from '../../lib/utils'

export default function TagInput({
  values,
  onChange,
  placeholder,
  name,
  max = 20
}: {
  values: string[]
  onChange: (values: string[]) => void
  placeholder?: string
  name: string
  max?: number
}) {
  const [draft, setDraft] = useState('')

  function add(value: string) {
    const clean = value.trim()
    if (!clean) return
    if (values.some((v) => v.toLowerCase() === clean.toLowerCase())) {
      setDraft('')
      return
    }
    onChange([...values, clean])
    setDraft('')
  }

  function remove(index: number) {
    onChange(values.filter((_, i) => i !== index))
  }

  return (
    <div>
      <div className="relative">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add(draft)
            }
            if (e.key === 'Backspace' && !draft && values.length > 0) {
              remove(values.length - 1)
            }
          }}
          onBlur={() => draft && add(draft)}
          placeholder={placeholder}
          disabled={values.length >= max}
          className={cn(
            'h-11 w-full rounded-xl border border-border bg-surface-raised px-4 text-[14px] text-ink-fg placeholder:text-ink-faint/70 outline-none transition-all duration-300',
            'hover:border-border focus:border-primary-400/60 focus:ring-4 focus:ring-primary-400/10',
            values.length >= max && 'opacity-50'
          )}
        />
        {draft && (
          <button
            onMouseDown={(e) => {
              e.preventDefault()
              add(draft)
            }}
            aria-label={`Add ${name}`}
            className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg bg-primary-500/20 text-primary-600 dark:text-primary-300 transition-colors hover:bg-primary-500/35"
          >
            <Plus className="h-4 w-4" />
          </button>
        )}
      </div>

      <AnimatePresence>
        {values.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="mt-3 flex flex-wrap gap-2 overflow-hidden"
          >
            {values.map((value, i) => (
              <motion.span
                key={value}
                layout
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                className="group inline-flex items-center gap-1.5 rounded-lg border border-primary-400/25 bg-primary-500/10 py-1 pl-2.5 pr-1 text-[13px] font-medium text-primary-600 dark:text-primary-300"
              >
                {value}
                <button
                  onClick={() => remove(i)}
                  aria-label={`Remove ${value}`}
                  className="flex h-5 w-5 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-rose-soft/15 hover:text-rose-soft"
                >
                  <X className="h-3 w-3" />
                </button>
              </motion.span>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
