'use client'

import { useCallback, useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, Map, RefreshCw, Wrench } from 'lucide-react'
import { apiGet, apiPost, apiPut, errorMessage } from '../../lib/api-client'
import type { ProfileOutput, Roadmap, RoleInfo } from '../../lib/types'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import RoadmapTimeline from '../../components/features/roadmap-timeline'
import LoadingState from '../../components/features/loading-state'
import EmptyState from '../../components/features/empty-state'
import { cn } from '../../lib/utils'

export default function RoadmapPage() {
  const reduce = useReducedMotion()
  const [roles, setRoles] = useState<RoleInfo[]>([])
  const [roleId, setRoleId] = useState('')
  const [skillsText, setSkillsText] = useState('')
  const [loading, setLoading] = useState(false)
  const [initialLoading, setInitialLoading] = useState(true)
  const [roadmap, setRoadmap] = useState<Roadmap | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [profileSkills, setProfileSkills] = useState<string[]>([])

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const [roleList, profile] = await Promise.all([
          apiGet<RoleInfo[]>('/content/roles'),
          apiGet<ProfileOutput>('/profiles/me').catch(() => null),
        ])
        if (!active) return
        setRoles(roleList || [])
        const skills = (profile?.skills ?? []).map((s) => s.name)
        setProfileSkills(skills)
        setSkillsText(skills.join(', '))
        if (profile?.pinned_role && (roleList || []).some((r) => r.id === profile.pinned_role)) {
          setRoleId(profile.pinned_role)
          const roadmap = await apiGet<Roadmap>(`/roadmap/me?role_id=${encodeURIComponent(profile.pinned_role)}`)
          if (active) setRoadmap(roadmap)
        } else if (roleList && roleList.length > 0 && !roleId) {
          setRoleId(roleList[0].id)
        }
      } catch (err) {
        if (active) setError(errorMessage(err))
      } finally {
        if (active) setInitialLoading(false)
      }
    })()
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function parseSkills(text: string) {
    return text
      .split(',')
      .map((s) => ({ name: s.trim(), proficiency: 3 }))
      .filter((s) => s.name)
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault()
    if (!roleId) return
    setLoading(true)
    setError(null)
    setRoadmap(null)
    try {
      if (profileSkills.length > 0) {
        const res = await apiGet<Roadmap>(`/roadmap/me?role_id=${encodeURIComponent(roleId)}`)
        setRoadmap(res)
      } else {
        const payload = { name: 'Anonymous', skills: parseSkills(skillsText), interests: [] }
        const res = await apiPost<Roadmap>(`/roadmap/?role_id=${encodeURIComponent(roleId)}`, payload)
        setRoadmap(res)
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const handleProgressChange = useCallback(
    async (completedTitles: string[]) => {
      if (!roleId) return
      setSaving(true)
      try {
        await apiPut<Roadmap>(`/roadmap/me/progress?role_id=${encodeURIComponent(roleId)}`, {
          completed: completedTitles,
        })
      } catch {
        /* keep local state even if persistence fails */
      } finally {
        setSaving(false)
      }
    },
    [roleId]
  )

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
      <motion.div
        initial={reduce ? undefined : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto max-w-2xl text-center"
      >
        <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary-400/25 bg-primary-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-primary-600 dark:text-primary-300">
          <Map className="h-3.5 w-3.5" /> Learning roadmap generator
        </span>
        <h1 className="font-display text-4xl font-bold text-ink-fg md:text-5xl">
          Your path to <span className="text-gradient">mastery</span>
        </h1>
        <p className="mx-auto mt-4 max-w-lg text-[15px] leading-relaxed text-ink-muted">
          Pick a target role, share what you already know, and get a sequenced roadmap from foundations to interview-ready.
        </p>
      </motion.div>

      {!roadmap && !initialLoading && (
        <motion.form
          onSubmit={handleGenerate}
          initial={reduce ? undefined : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          className="glass-deep relative mx-auto mt-10 overflow-hidden rounded-3xl p-6 shadow-lift sm:p-8"
        >
          <div aria-hidden className="absolute -right-16 -top-16 h-44 w-44 rounded-full bg-cyan-glow/10 blur-[70px]" />

          <p className="relative text-[13px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
            Choose your target role
          </p>
          <div className="relative mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(roles.length > 0 ? roles : []).map((role) => {
              const active = roleId === role.id
              return (
                <button
                  key={role.id}
                  type="button"
                  onClick={() => setRoleId(role.id)}
                  className={cn(
                    'group relative flex items-center gap-3 rounded-2xl border px-4 py-3.5 text-left transition-all duration-200',
                    active
                      ? 'border-primary-400/50 bg-primary-500/12 shadow-glow'
                      : 'border-border bg-surface-raised hover:border-white/20'
                  )}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-raised text-sm font-bold text-primary-700 dark:text-primary-300">
                    {role.title.charAt(0)}
                  </span>
                  <span className="min-w-0">
                    <span className={cn('block truncate text-sm font-semibold', active ? 'text-primary-600 dark:text-primary-300' : 'text-ink-fg')}>
                      {role.title}
                    </span>
                    <span className="block truncate text-xs text-ink-muted">{role.category}</span>
                  </span>
                  {active && (
                    <span className="absolute right-3 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full bg-mint">
                      <Check className="h-3 w-3 text-ink-950" />
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          <div className="relative mt-6 max-w-md">
            <Input
              label="Skills you already have (optional)"
              id="skills"
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              placeholder="Python, SQL, Docker…"
              hint="The roadmap adapts its starting point to your current level."
            />
          </div>

          <div className="relative mt-6">
            <Button type="submit" loading={loading || initialLoading} className="w-full sm:w-auto" disabled={!roleId}>
              {!loading && !initialLoading && <Map className="h-4 w-4" />}
              {loading ? 'Mapping your learning path…' : initialLoading ? 'Loading roles…' : 'Generate my roadmap'}
            </Button>
          </div>
        </motion.form>
      )}

      {error && (
        <motion.p
          initial={reduce ? undefined : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="mx-auto mt-6 max-w-3xl rounded-xl border border-rose-soft/25 bg-rose-soft/8 px-4 py-3 text-sm text-rose-soft"
        >
          {error}
        </motion.p>
      )}

      <div className="mt-12">
        {initialLoading || loading ? (
          <LoadingState rows={3} />
        ) : roadmap ? (
          <>
            <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl font-bold text-ink-fg">
                Learning roadmap — <span className="text-gradient">{roadmap.role_title}</span>
              </h2>
              <button
                onClick={() => setRoadmap(null)}
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface-raised px-4 py-2 text-sm font-semibold text-ink-muted transition-all hover:border-primary-400/40 hover:text-primary-600 dark:hover:text-primary-300"
              >
                <RefreshCw className="h-4 w-4" /> Regenerate
              </button>
            </div>
            <RoadmapTimeline
              roleTitle={roadmap.role_title}
              stages={roadmap.stages}
              percentComplete={roadmap.percent_complete}
              completedTitles={roadmap.completed}
              onProgressChange={handleProgressChange}
              saving={saving}
            />
          </>
        ) : (
          <div className="pt-4">
            <EmptyState
              icon={Wrench}
              title="No roadmap yet"
              description="Pick your target role above and generate a personalized, staged learning path with curated resources."
            />
          </div>
        )}
      </div>
    </div>
  )
}
