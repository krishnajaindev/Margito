'use client'

import { useEffect, useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronDown, Search, X } from 'lucide-react'
import { apiGet } from '../../lib/api-client'
import { cn } from '../../lib/utils'

export interface TaggedSkill {
  name: string
  proficiency: number
}

const PROFICIENCY_LABELS = ['', 'Learning', 'Novice', 'Intermediate', 'Advanced', 'Expert']

export default function SkillInput({
  skills,
  onChange
}: {
  skills: TaggedSkill[]
  onChange: (skills: TaggedSkill[]) => void
}) {
  const [draft, setDraft] = useState('')
  const [categories, setCategories] = useState<Array<{ name: string; skills: string[] }>>([])
  const [openCategories, setOpenCategories] = useState<Set<string>>(new Set())

  useEffect(() => {
    let active = true
    apiGet<{ categories: Array<{ name: string; skills: string[] }> }>('/content/skills')
      .then((res) => {
        if (!active) return
        const cats = res.categories ?? []
        if (cats.length > 0) {
          setCategories(cats)
          setOpenCategories(new Set([cats[0].name]))
        }
      })
      .catch(() => {
        /* keep empty categories — free-typing still works */
      })
    return () => {
      active = false
    }
  }, [])

  const q = draft.trim().toLowerCase()

  const filteredCategories = useMemo(() => {
    if (!q) return categories
    return categories
      .map((c) => ({ ...c, skills: c.skills.filter((s) => s.toLowerCase().includes(q)) }))
      .filter((c) => c.skills.length > 0)
  }, [categories, q])

  const flatMatches = useMemo(() => {
    const all = categories.flatMap((c) => c.skills)
    return all
      .filter(
        (s) =>
          s.toLowerCase().includes(q) &&
          !skills.some((sk) => sk.name.toLowerCase() === s.toLowerCase())
      )
      .slice(0, 5)
  }, [categories, q, skills])

  function addSkill(name: string, proficiency = 3) {
    const clean = name.trim()
    if (!clean) return
    if (skills.some((s) => s.name.toLowerCase() === clean.toLowerCase())) {
      setDraft('')
      return
    }
    onChange([...skills, { name: clean, proficiency }])
    setDraft('')
  }

  function removeSkill(index: number) {
    onChange(skills.filter((_, i) => i !== index))
  }

  function setProficiency(index: number, proficiency: number) {
    onChange(skills.map((s, i) => (i === index ? { ...s, proficiency } : s)))
  }

  function toggleCategory(name: string) {
    setOpenCategories((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  return (
    <div>
      {/* Search / add */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              if (flatMatches[0]) addSkill(flatMatches[0])
              else if (draft.trim()) addSkill(draft, 3)
            }
          }}
          placeholder="Search skills or type your own and press Enter…"
          className="h-12 w-full rounded-xl border border-border bg-surface-raised pl-10 pr-4 text-[15px] text-ink-fg placeholder:text-ink-faint/70 outline-none transition-all duration-300 hover:border-border focus:border-primary-400/60 focus:ring-4 focus:ring-primary-400/10"
        />
      </div>

      <AnimatePresence>
        {draft && flatMatches.length > 0 && (
          <motion.ul
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="absolute z-20 mt-2 w-full overflow-hidden rounded-xl border border-border bg-surface-raised shadow-lift"
          >
            {flatMatches.map((s) => (
              <li key={s}>
                <button
                  onMouseDown={() => addSkill(s)}
                  className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm text-ink-muted transition-colors hover:bg-surface-raised hover:text-ink-fg"
                >
                  {s}
                  <span className="text-xs text-ink-faint">Add +</span>
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>

      {/* Category quick-add */}
      {categories.length > 0 && (
        <div className="mt-4 space-y-2">
          {filteredCategories.map((cat) => {
            const open = openCategories.has(cat.name)
            return (
              <div key={cat.name} className="overflow-hidden rounded-xl border border-border bg-surface-raised">
                <button
                  onClick={() => toggleCategory(cat.name)}
                  className="flex w-full items-center justify-between px-4 py-2.5 text-left"
                >
                  <span className="text-[13px] font-semibold text-ink-muted">{cat.name}</span>
                  <ChevronDown
                    className={cn('h-4 w-4 text-ink-faint transition-transform duration-200', open && 'rotate-180')}
                  />
                </button>
                <AnimatePresence initial={false}>
                  {open && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="flex flex-wrap gap-1.5 px-4 pb-3.5">
                        {cat.skills.map((s) => {
                          const active = skills.some((sk) => sk.name.toLowerCase() === s.toLowerCase())
                          return (
                            <button
                              key={s}
                              onClick={() => (active ? removeSkill(skills.findIndex((sk) => sk.name.toLowerCase() === s.toLowerCase())) : addSkill(s))}
                              className={cn(
                                'rounded-full border px-2.5 py-1 text-[12px] font-medium transition-all',
                                active
                                  ? 'border-primary-400/50 bg-primary-500/15 text-primary-600 dark:text-primary-300'
                                  : 'border-border bg-surface-raised text-ink-faint hover:border-primary-400/40 hover:text-primary-600 dark:hover:text-primary-300'
                              )}
                            >
                              {s}
                            </button>
                          )
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )
          })}
        </div>
      )}

      {/* Selected skills with proficiency */}
      {skills.length > 0 && (
        <div className="mt-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-semibold text-ink-muted">
              Your skills <span className="text-ink-faint">({skills.length})</span>
            </p>
            <p className="text-[11px] text-ink-faint">Rate your level — it tunes your matches & roadmap</p>
          </div>
          <AnimatePresence>
            {skills.map((skill, i) => (
              <motion.div
                key={skill.name}
                layout
                initial={{ opacity: 0, scale: 0.96, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                className="flex items-center gap-3 rounded-xl border border-primary-400/20 bg-primary-500/8 px-3.5 py-2.5"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-primary-700 dark:text-primary-300">{skill.name}</span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((p) => (
                    <button
                      key={p}
                      onClick={() => setProficiency(i, p)}
                      aria-label={`${skill.name}: ${PROFICIENCY_LABELS[p]}`}
                      className={cn(
                        'h-5 w-5 rounded-md border text-[10px] font-bold transition-all',
                        p <= skill.proficiency
                          ? 'border-primary-400/50 bg-primary-500/30 text-primary-700 dark:text-primary-300'
                          : 'border-border bg-transparent text-ink-faint hover:border-border'
                      )}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <span className="hidden w-20 text-[11px] font-medium text-ink-muted sm:block">
                  {PROFICIENCY_LABELS[skill.proficiency]}
                </span>
                <button
                  onClick={() => removeSkill(i)}
                  aria-label={`Remove ${skill.name}`}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-rose-soft/15 hover:text-rose-soft"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  )
}
