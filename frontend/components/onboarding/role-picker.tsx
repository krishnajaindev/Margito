'use client'

import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Check, Search, Target } from 'lucide-react'
import { apiGet } from '../../lib/api-client'
import type { RoleInfo } from '../../lib/types'
import { cn } from '../../lib/utils'

export default function RolePicker({
  value,
  onChange
}: {
  value: string | null
  onChange: (roleId: string | null) => void
}) {
  const [roles, setRoles] = useState<RoleInfo[]>([])
  const [query, setQuery] = useState('')
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    let active = true
    apiGet<RoleInfo[]>('/recommendations/roles')
      .then((r) => {
        if (active && Array.isArray(r)) setRoles(r)
      })
      .catch(() => {
        /* keep empty — role choice is optional */
      })
    return () => {
      active = false
    }
  }, [])

  const q = query.trim().toLowerCase()
  const matches = useMemo(
    () =>
      roles
        .filter(
          (r) =>
            !q ||
            r.title.toLowerCase().includes(q) ||
            r.category.toLowerCase().includes(q) ||
            r.required_skills.some((s) => s.toLowerCase().includes(q))
        )
        .slice(0, 8),
    [roles, q]
  )

  const selected = roles.find((r) => r.id === value)

  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          placeholder="Search roles — e.g. Data Scientist, DevOps…"
          className="h-12 w-full rounded-xl border border-white/10 bg-ink-900/60 pl-10 pr-4 text-[15px] text-ink-fg placeholder:text-ink-faint/70 outline-none transition-all duration-300 hover:border-white/20 focus:border-primary-400/60 focus:ring-4 focus:ring-primary-400/10"
        />
      </div>

      {!value && focused && matches.length > 0 && (
        <motion.ul
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.2 }}
          className="absolute z-20 mt-2 w-full overflow-hidden rounded-xl border border-white/10 bg-ink-850 shadow-lift"
        >
          {matches.map((role) => (
            <li key={role.id}>
              <button
                onMouseDown={(e) => {
                  e.preventDefault()
                  onChange(role.id)
                  setQuery('')
                }}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-white/5"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-ink-fg">{role.title}</span>
                  <span className="block text-xs text-ink-faint">
                    {role.category} · {role.seniority}
                  </span>
                </span>
                <span className="shrink-0 rounded-full border border-white/10 bg-white/4 px-2 py-0.5 text-[11px] text-ink-muted">
                  {role.required_skills.length} skills
                </span>
              </button>
            </li>
          ))}
        </motion.ul>
      )}

      {value && selected && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-3 flex items-center gap-3 rounded-xl border border-primary-400/40 bg-primary-500/12 px-4 py-3"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-500/20 text-primary-200">
            <Target className="h-4.5 w-4.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-ink-fg">{selected.title}</span>
            <span className="block text-xs text-ink-faint">
              {selected.category} · {selected.seniority} · {selected.required_skills.length} core skills
            </span>
          </span>
          <button
            onClick={() => {
              onChange(null)
              setQuery('')
            }}
            aria-label="Clear role"
            className="shrink-0 rounded-lg border border-white/10 px-3 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:border-rose-soft/40 hover:text-rose-soft"
          >
            Clear
          </button>
        </motion.div>
      )}

      {value && !selected && (
        <div className="mt-3 flex items-center gap-3 rounded-xl border border-white/10 bg-white/3 px-4 py-3">
          <Check className="h-4 w-4 text-mint" />
          <span className="text-sm text-ink-muted">Target role saved</span>
        </div>
      )}

      {!value && roles.length > 0 && !focused && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {roles
            .slice(0, 6)
            .map((role) => (
              <button
                key={role.id}
                onClick={() => onChange(role.id)}
                className={cn(
                  'rounded-full border px-3 py-1 text-[12px] font-medium transition-all',
                  'border-white/10 bg-white/3 text-ink-faint hover:border-primary-400/40 hover:text-primary-200'
                )}
              >
                {role.title}
              </button>
            ))}
        </div>
      )}
    </div>
  )
}
