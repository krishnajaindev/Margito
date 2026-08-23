'use client'

import { useCallback, useEffect, useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { Compass, RefreshCw, Search, Target } from 'lucide-react'
import { apiDelete, apiGet, apiPost, apiPut, errorMessage } from '../../lib/api-client'
import type { ProfileOutput, RoleRecommendation } from '../../lib/types'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/input'
import RoleCard from '../../components/features/role-card'
import LoadingState from '../../components/features/loading-state'
import EmptyState from '../../components/features/empty-state'

const PIN_KEY = 'margito-target-role'

export default function RecommendationsPage() {
  const reduce = useReducedMotion()
  const [skillsText, setSkillsText] = useState('')
  const [interestsText, setInterestsText] = useState('')
  const [loading, setLoading] = useState(false)
  const [initialLoading, setInitialLoading] = useState(true)
  const [results, setResults] = useState<RoleRecommendation[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pinned, setPinned] = useState<string | null>(null)
  const [hasSearched, setHasSearched] = useState(false)
  const [profile, setProfile] = useState<ProfileOutput | null>(null)

  function parseSkills(text: string) {
    return text
      .split(',')
      .map((s) => ({ name: s.trim(), proficiency: 3 }))
      .filter((s) => s.name)
  }

  function parseList(text: string) {
    return text.split(',').map((s) => s.trim()).filter(Boolean)
  }

  const loadPinned = useCallback(async () => {
    const local = typeof window !== 'undefined' ? window.localStorage.getItem(PIN_KEY) : null
    if (local) setPinned(local)
    try {
      const p = await apiGet<ProfileOutput>('/profiles/me')
      if (p?.pinned_role) setPinned(p.pinned_role)
    } catch {
      /* no profile yet — fine */
    }
  }, [])

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const p = await apiGet<ProfileOutput>('/profiles/me')
        if (!active) return
        setProfile(p)
        const skills = (p.skills ?? []).map((s) => s.name).join(', ')
        const interests = (p.interests ?? []).join(', ')
        setSkillsText(skills)
        setInterestsText(interests)
        if (p.pinned_role) setPinned(p.pinned_role)
        else if (typeof window !== 'undefined') {
          const local = window.localStorage.getItem(PIN_KEY)
          if (local) setPinned(local)
        }
        if (skills.trim() || interests.trim()) {
          await runFromProfile(p)
        }
      } catch {
        if (!active) return
        await loadPinned()
      } finally {
        if (active) setInitialLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [loadPinned])

  async function runFromProfile(p: ProfileOutput) {
    setLoading(true)
    setError(null)
    try {
      const res = await apiGet<{ recommendations: RoleRecommendation[] }>('/recommendations/me')
      setResults(res.recommendations || [])
      setHasSearched(true)
      setProfile(p)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  async function handleGet(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      const payload = {
        name: profile?.name || 'Anonymous',
        skills: parseSkills(skillsText),
        interests: parseList(interestsText)
      }
      const res = await apiPost<{ recommendations: RoleRecommendation[] }>('/recommendations/', payload)
      setResults(res.recommendations || [])
      setHasSearched(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  async function togglePin(roleId: string) {
    const next = pinned === roleId ? null : roleId
    setPinned(next)
    if (typeof window !== 'undefined') {
      if (next) window.localStorage.setItem(PIN_KEY, next)
      else window.localStorage.removeItem(PIN_KEY)
    }
    // Persist server-side so the roadmap/dashboard follow the pinned role.
    try {
      if (next) {
        await apiPut<ProfileOutput>('/profiles/me/pinned-role', { pinned_role: next })
      } else {
        await apiDelete<ProfileOutput>('/profiles/me/pinned-role')
      }
    } catch {
      /* keep local state; endpoint requires an existing profile */
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
      <motion.div
        initial={reduce ? undefined : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto max-w-2xl text-center"
      >
        <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary-400/25 bg-primary-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-primary-700 dark:text-primary-300">
          <Compass className="h-3.5 w-3.5" /> Career matching engine
        </span>
        <h1 className="font-display text-4xl font-bold text-ink-fg md:text-5xl">
          Roles that <span className="text-gradient">fit you</span>
        </h1>
        <p className="mx-auto mt-4 max-w-lg text-[15px] leading-relaxed text-ink-muted">
          {profile
            ? 'These are ranked from your saved profile — tweak skills or interests and re-run anytime.'
            : 'Tell us what you know and what excites you — we\'ll rank the careers that fit your profile and show exactly what to grow next.'}
        </p>
      </motion.div>

      {profile && (
        <motion.div
          initial={reduce ? undefined : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto mt-8 max-w-3xl"
        >
          <div className="glass-deep flex items-center justify-between rounded-2xl px-5 py-4">
            <p className="text-sm text-ink-muted">
              Showing matches for <span className="font-semibold text-ink-fg">{profile.name || 'your profile'}</span>
              {profile.career_goal ? (
                <>
                  {' '}· goal: <span className="text-primary-300">{profile.career_goal}</span>
                </>
              ) : null}
            </p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => runFromProfile(profile)}
              disabled={loading}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Re-run with my profile
            </Button>
          </div>
        </motion.div>
      )}

      <motion.form
        onSubmit={handleGet}
        initial={reduce ? undefined : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
        className="glass-deep relative mx-auto mt-10 max-w-3xl overflow-hidden rounded-3xl p-6 shadow-lift sm:p-7"
      >
        <div aria-hidden className="absolute -left-16 -top-16 h-40 w-40 rounded-full bg-primary-500/15 blur-[70px]" />
        <div className="relative grid gap-4 sm:grid-cols-2">
          <Input
            label="Your skills"
            id="skills"
            value={skillsText}
            onChange={(e) => setSkillsText(e.target.value)}
            placeholder="Python, React, SQL…"
          />
          <Input
            label="Your interests"
            id="interests"
            value={interestsText}
            onChange={(e) => setInterestsText(e.target.value)}
            placeholder="Data & AI, Web Development…"
          />
        </div>
        <div className="relative mt-5 flex justify-end">
          <Button type="submit" loading={loading} className="w-full sm:w-auto">
            {!loading && <Search className="h-4 w-4" />}
            {loading ? 'Matching your profile…' : 'Find my matches'}
          </Button>
        </div>
      </motion.form>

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
        ) : results.length > 0 ? (
          <>
            <div className="mb-8 flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-ink-fg">
                Top {results.length} recommendations
              </h2>
              {pinned && (
                <span className="hidden items-center gap-2 rounded-full border border-mint/25 bg-mint/10 px-3.5 py-1.5 text-xs font-semibold text-mint sm:inline-flex">
                  <Target className="h-3.5 w-3.5" />
                  Target pinned — roadmaps & interviews will follow it
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              <AnimatePresence>
                {results.map((r, idx) => (
                  <RoleCard
                    key={r.role_id}
                    title={r.title}
                    fitScore={r.fit_score}
                    explanation={r.explanation}
                    matched={r.matched_skills}
                    missing={r.missing_skills}
                    pinned={pinned === r.role_id}
                    onPin={() => togglePin(r.role_id)}
                    rank={idx}
                    delay={idx * 0.06}
                  />
                ))}
              </AnimatePresence>
            </div>
          </>
        ) : hasSearched ? (
          <EmptyState
            icon={Compass}
            title="No matches found"
            description="We couldn't find roles for that input. Try adding a few skills like Python or React, or broaden your interests."
            action={
              <button onClick={() => setHasSearched(false)} className="text-sm font-semibold text-primary-600 hover:text-primary-700 dark:text-primary-300 dark:hover:text-primary-200">
                Try again
              </button>
            }
          />
        ) : null}
      </div>
    </div>
  )
}
