'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  Compass,
  FileSearch,
  Map,
  Mic,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target
} from 'lucide-react'
import Progress from '../../components/ui/progress'
import ScoreRing from '../../components/ui/score-ring'
import { StaggerGroup, StaggerItem } from '../../components/motion/Stagger'
import { apiGet, errorMessage } from '../../lib/api-client'
import type { DashboardStats, SkillVerificationSummary } from '../../lib/types'
import { cn } from '../../lib/utils'
import { useAuth } from '../../lib/auth'

const MODULES = [
  {
    href: '/recommendations',
    icon: Compass,
    title: 'Career matches',
    desc: 'Find and pin the role that fits you best.',
    accent: 'text-primary-300',
    bg: 'from-primary-500/20'
  },
  {
    href: '/roadmap',
    icon: Map,
    title: 'Learning roadmap',
    desc: 'Follow your staged path to mastery.',
    accent: 'text-cyan-glow',
    bg: 'from-cyan-glow/15'
  },
  {
    href: '/resume',
    icon: FileSearch,
    title: 'Resume analyzer',
    desc: 'Score and sharpen your resume for the ATS.',
    accent: 'text-lavender',
    bg: 'from-lavender/15'
  },
  {
    href: '/jobs',
    icon: Briefcase,
    title: 'Job matching',
    desc: 'Discover roles that genuinely fit your profile.',
    accent: 'text-mint',
    bg: 'from-mint/15'
  },
  {
    href: '/onboarding',
    icon: BarChart3,
    title: 'Profile intelligence',
    desc: 'Update your skills, interests and goals anytime.',
    accent: 'text-sky-soft',
    bg: 'from-sky-soft/15'
  },
  {
    href: '/verify-skills',
    icon: ShieldCheck,
    title: 'Verify skills',
    desc: 'Prove your skills with timed 10-question AI quizzes (≥85%).',
    accent: 'text-mint',
    bg: 'from-mint/15'
  },
  {
    href: '/interview',
    icon: Mic,
    title: 'Mock interviews',
    desc: 'Practice live, get a structured report.',
    accent: 'text-amber-soft',
    bg: 'from-amber-soft/15'
  }
]

function pulseColor(v: number): 'primary' | 'cyan' | 'mint' | 'amber' {
  if (v >= 70) return 'mint'
  if (v >= 40) return 'primary'
  return 'amber'
}

export default function DashboardPage() {
  const reduce = useReducedMotion()
  const { user } = useAuth()
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [skillStatus, setSkillStatus] = useState<SkillVerificationSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    Promise.all([
      apiGet<DashboardStats>('/dashboard/me'),
      apiGet<SkillVerificationSummary>('/skills/verification/status').catch(() => null)
    ])
      .then(([s, sk]) => {
        if (!active) return
        setStats(s)
        if (sk) setSkillStatus(sk)
      })
      .catch((err) => active && setError(errorMessage(err)))
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [])

  const titleize = (id: string | null) =>
    id
      ? id
          .replace(/_/g, ' ')
          .replace(/\b\w/g, (c) => c.toUpperCase())
      : 'No target pinned yet'

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
      {/* Header */}
      <motion.div
        initial={reduce ? undefined : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between"
      >
        <div>
          <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary-400/25 bg-primary-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-primary-700 dark:text-primary-300">
            <Sparkles className="h-3.5 w-3.5" /> Your career cockpit
          </span>
          <h1 className="font-display text-4xl font-bold text-ink-fg md:text-5xl">
            Welcome back <span className="text-gradient">{user?.name || 'pilot'}</span>
          </h1>
          <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-ink-muted">
            Everything you need to grow, in one calm, focused place. Your stats are computed live from your profile.
          </p>
        </div>
        <Link
          href="/onboarding"
          className="inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-gradient-to-b from-primary-400 to-primary-600 px-6 text-sm font-semibold text-white shadow-[0_8px_28px_-8px_rgba(99,102,241,0.6)] transition-all hover:-translate-y-0.5"
        >
          Update profile <ArrowRight className="h-4 w-4" />
        </Link>
      </motion.div>

      {loading && (
        <div className="glass-deep mt-12 flex items-center justify-center rounded-[28px] p-14 text-ink-muted">
          Crunching your live career stats…
        </div>
      )}

      {!loading && error && (
        <div className="glass-deep mt-12 rounded-[28px] border-rose-soft/25 p-8 text-center text-sm text-rose-soft">
          {error}
        </div>
      )}

      {!loading && stats && !stats.profile_present && (
        <motion.div
          initial={reduce ? undefined : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          className="glass-deep mt-12 rounded-[28px] p-9 text-center"
        >
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-500/15">
            <Target className="h-6 w-6 text-primary-300" />
          </span>
          <h2 className="mt-4 font-display text-2xl font-bold text-ink-fg">Let&apos;s build your profile first</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-muted">
            Every metric here is computed from your saved profile. Complete onboarding and this dashboard comes to life.
          </p>
          <Link
            href="/onboarding"
            className="mt-6 inline-flex h-12 items-center gap-2 rounded-xl bg-gradient-to-b from-primary-400 to-primary-600 px-6 text-sm font-semibold text-white transition-all hover:-translate-y-0.5"
          >
            Start onboarding <ArrowRight className="h-4 w-4" />
          </Link>
        </motion.div>
      )}

      {stats?.profile_present && (
        <>
          {/* Career pulse */}
          <motion.div
            initial={reduce ? undefined : { opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="glass-deep relative mt-12 overflow-hidden rounded-[28px] p-7 shadow-lift sm:p-9"
          >
            <div aria-hidden className="absolute -left-20 -top-24 h-56 w-56 rounded-full bg-primary-500/18 blur-[80px]" />
            <div aria-hidden className="absolute -bottom-24 -right-16 h-56 w-56 rounded-full bg-cyan-glow/10 blur-[80px]" />

            <div className="relative grid grid-cols-1 gap-8 lg:grid-cols-[1fr_auto]">
              <div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-2 rounded-full border border-primary-400/30 bg-primary-500/12 px-3.5 py-1.5 text-[13px] font-semibold text-primary-600 dark:text-primary-300">
                    <Target className="h-3.5 w-3.5" /> {titleize(stats.pinned_role)}
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-3 py-1.5 text-xs font-semibold ring-1 ring-inset',
                      stats.interview_readiness >= 70
                        ? 'bg-mint/12 text-mint ring-mint/25'
                        : 'bg-amber-soft/12 text-amber-soft ring-amber-soft/25'
                    )}
                  >
                    {stats.interview_readiness >= 70 ? 'On track' : 'Building momentum'}
                  </span>
                </div>
                <h2 className="mt-5 font-display text-2xl font-bold text-ink-fg">Your career pulse</h2>
                <p className="mt-1.5 text-sm text-ink-muted">
                  A live snapshot of readiness — from your saved profile, resume, roadmap and job matches.
                </p>
                <div className="mt-7 max-w-lg space-y-5">
                  <Progress
                    label="Profile completeness"
                    value={stats.profile_completeness}
                    color={pulseColor(stats.profile_completeness)}
                    showLabel
                  />
                  <Progress
                    label="Roadmap progress"
                    value={stats.roadmap_progress}
                    color="cyan"
                    showLabel
                  />
                  <Progress
                    label="Resume strength"
                    value={stats.resume_strength}
                    color={pulseColor(stats.resume_strength)}
                    showLabel
                  />
                </div>
              </div>

              <div className="flex items-center justify-center gap-6 lg:flex-col">
                <div className="flex flex-col items-center">
                  <ScoreRing
                    value={stats.interview_readiness}
                    sublabel="Interview readiness"
                    color={pulseColor(stats.interview_readiness)}
                  />
                  <span className="mt-2 text-xs text-ink-faint">composite of your signals</span>
                </div>
                <div className="flex flex-col items-center">
                  <ScoreRing value={stats.match_strength} sublabel="Match strength" color="cyan" />
                  <span className="mt-2 text-xs text-ink-faint">across {stats.skills} skills in {stats.categories} categories</span>
                </div>
              </div>
            </div>
          </motion.div>

          {/* Skill verification status */}
          {skillStatus && skillStatus.total_skills > 0 && (
            <motion.div
              initial={reduce ? undefined : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
              className="glass-deep mt-8 overflow-hidden rounded-[28px] p-7 sm:p-9"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-ink-fg">Skill verification status</h2>
                  <p className="mt-1 text-sm text-ink-muted">
                    {skillStatus.verified_count} of {skillStatus.total_skills} profile skills verified (≥85% required).
                  </p>
                </div>
                <Link
                  href="/verify-skills"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-mint/30 bg-mint/10 px-4 py-2 text-xs font-semibold text-mint transition-colors hover:bg-mint/20"
                >
                  Verify your skills <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                {skillStatus.skills.map((sk) => (
                  <Link
                    key={sk.skill_name}
                    href="/verify-skills"
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                      sk.verified
                        ? 'border-mint/30 bg-mint/10 text-mint hover:bg-mint/20'
                        : 'border-amber-soft/25 bg-amber-soft/8 text-amber-soft hover:bg-amber-soft/15'
                    )}
                  >
                    {sk.verified ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldAlert className="h-3.5 w-3.5" />}
                    {sk.skill_name}
                    <span className="opacity-75">
                      {sk.verified && sk.best_score !== null ? `${sk.best_score}%` : 'Not verified'}
                    </span>
                  </Link>
                ))}
              </div>
            </motion.div>
          )}

          {/* Interview stats */}
          {stats.interview_count > 0 && (
            <motion.div
              initial={reduce ? undefined : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
              className="glass-deep mt-8 overflow-hidden rounded-[28px] p-7 sm:p-9"
            >
              <h2 className="font-display text-xl font-bold text-ink-fg">Interview performance</h2>
              <p className="mt-1.5 text-sm text-ink-muted">Real scores from your completed mock interviews.</p>
              <div className="mt-6 grid grid-cols-3 gap-6 text-center">
                <div>
                  <p className="font-display text-3xl font-bold text-ink-fg">{stats.interview_count}</p>
                  <p className="mt-1 text-xs text-ink-muted">Interviews completed</p>
                </div>
                <div>
                  <p className={cn('font-display text-3xl font-bold', pulseColor(stats.interview_avg_score) === 'mint' ? 'text-mint' : pulseColor(stats.interview_avg_score) === 'primary' ? 'text-primary-300' : 'text-amber-soft')}>
                    {Math.round(stats.interview_avg_score)}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">Average score</p>
                </div>
                <div>
                  <p className={cn('font-display text-3xl font-bold', pulseColor(stats.interview_latest_score) === 'mint' ? 'text-mint' : pulseColor(stats.interview_latest_score) === 'primary' ? 'text-primary-300' : 'text-amber-soft')}>
                    {Math.round(stats.interview_latest_score)}
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">Latest score</p>
                </div>
              </div>
            </motion.div>
          )}

          {/* Modules */}
          <div className="mt-14">
            <h2 className="font-display text-xl font-bold text-ink-fg">Explore your modules</h2>
            <StaggerGroup className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {MODULES.map((mod) => (
                <StaggerItem key={mod.href}>
                  <Link href={mod.href} className="block h-full">
                    <div className="glass group relative h-full overflow-hidden rounded-2xl p-6 transition-all duration-300 hover:-translate-y-1.5 hover:border-primary-400/25 hover:shadow-glow">
                      <div
                        aria-hidden
                        className={cn(
                          'absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gradient-to-br to-transparent opacity-0 blur-2xl transition-opacity duration-500 group-hover:opacity-100',
                          mod.bg
                        )}
                      />
                      <div className="relative flex items-start justify-between">
                        <span className={cn('inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface-raised', mod.accent)}>
                          <mod.icon className="h-6 w-6" />
                        </span>
                        <ArrowRight className="h-5 w-5 text-ink-faint transition-all duration-300 group-hover:translate-x-1 group-hover:text-primary-700 dark:group-hover:text-primary-300" />
                      </div>
                      <h3 className="relative mt-5 font-display text-lg font-bold text-ink-fg">{mod.title}</h3>
                      <p className="relative mt-1.5 text-sm leading-relaxed text-ink-muted">{mod.desc}</p>
                    </div>
                  </Link>
                </StaggerItem>
              ))}
            </StaggerGroup>
          </div>
        </>
      )}
    </div>
  )
}
