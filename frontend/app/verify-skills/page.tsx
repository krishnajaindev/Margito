'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Flame,
  Gauge,
  History,
  Layers,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  Timer,
  X,
  XCircle,
} from 'lucide-react'
import { apiGet, apiPost, errorMessage } from '../../lib/api-client'
import type {
  SkillStatusItem,
  SkillVerificationHistoryItem,
  SkillVerificationResult,
  SkillVerificationStartResponse,
  SkillVerificationSummary,
} from '../../lib/types'
import { Button } from '../../components/ui/button'
import { Badge } from '../../components/ui/badge'
import ScoreRing from '../../components/ui/score-ring'
import { cn } from '../../lib/utils'

type View = 'overview' | 'quiz' | 'result' | 'history'
type FilterTab = 'all' | 'unverified' | 'verified'

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

function difficultyBadgeClass(diff: string): string {
  if (diff === 'easy') return 'bg-mint/12 text-mint border-mint/25'
  if (diff === 'hard') return 'bg-rose-soft/12 text-rose-soft border-rose-soft/25'
  return 'bg-amber-soft/12 text-amber-soft border-amber-soft/25'
}

export default function VerifySkillsPage() {
  const reduce = useReducedMotion()

  const [view, setView] = useState<View>('overview')
  const [filter, setFilter] = useState<FilterTab>('all')
  const [summary, setSummary] = useState<SkillVerificationSummary | null>(null)
  const [history, setHistory] = useState<SkillVerificationHistoryItem[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Modal state
  const [modalSkill, setModalSkill] = useState<SkillStatusItem | null>(null)
  const [startingQuiz, setStartingQuiz] = useState(false)

  // Active quiz state
  const [quiz, setQuiz] = useState<SkillVerificationStartResponse | null>(null)
  const [currentIdx, setCurrentIdx] = useState(0)
  const [selections, setSelections] = useState<Record<string, number>>({})
  const [remainingSec, setRemainingSec] = useState(600)
  const [qElapsedSec, setQElapsedSec] = useState(0)
  const [tabSwitches, setTabSwitches] = useState(0)
  const [submitting, setSubmitting] = useState(false)

  // Timing refs for exact per-question & total ms tracking
  const quizStartMsRef = useRef<number>(0)
  const qEnterMsRef = useRef<number>(0)
  const qTimeAccumRef = useRef<Record<string, number>>({})
  const submittedRef = useRef(false)

  // Result state
  const [result, setResult] = useState<SkillVerificationResult | null>(null)

  const loadSummary = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await apiGet<SkillVerificationSummary>('/skills/verification/status')
      setSummary(data)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSummary()
  }, [loadSummary])

  // Record time spent on the current question before leaving/submitting
  const flushCurrentQuestionTime = useCallback(() => {
    if (!quiz) return
    const q = quiz.questions[currentIdx]
    if (!q || !qEnterMsRef.current) return
    const delta = Math.max(0, Date.now() - qEnterMsRef.current)
    qTimeAccumRef.current[q.id] = (qTimeAccumRef.current[q.id] ?? 0) + delta
    qEnterMsRef.current = Date.now()
  }, [quiz, currentIdx])

  const submitQuiz = useCallback(async () => {
    if (!quiz || submittedRef.current) return
    submittedRef.current = true
    flushCurrentQuestionTime()
    setSubmitting(true)
    setError(null)

    const totalMs = Math.max(0, Date.now() - quizStartMsRef.current)
    const answers = quiz.questions.map((q) => ({
      question_id: q.id,
      selected_index: selections[q.id] !== undefined ? selections[q.id] : null,
      time_ms: Math.round(qTimeAccumRef.current[q.id] ?? 0),
    }))

    try {
      const res = await apiPost<SkillVerificationResult>(`/skills/verification/${quiz.attempt_id}/submit`, {
        answers,
        total_time_ms: totalMs,
        tab_switches: tabSwitches,
      })
      setResult(res)
      setView('result')
      void loadSummary()
    } catch (err) {
      submittedRef.current = false
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }, [quiz, flushCurrentQuestionTime, selections, tabSwitches, loadSummary])

  // Live 1-second quiz countdown & per-question stopwatch
  useEffect(() => {
    if (view !== 'quiz' || !quiz) return
    const timer = setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - quizStartMsRef.current) / 1000)
      const left = Math.max(0, quiz.time_limit_sec - elapsedSec)
      setRemainingSec(left)

      const q = quiz.questions[currentIdx]
      if (q) {
        const priorMs = qTimeAccumRef.current[q.id] ?? 0
        const activeMs = qEnterMsRef.current ? Date.now() - qEnterMsRef.current : 0
        setQElapsedSec(Math.floor((priorMs + activeMs) / 1000))
      }

      if (left <= 0 && !submittedRef.current) {
        void submitQuiz()
      }
    }, 500)
    return () => clearInterval(timer)
  }, [view, quiz, currentIdx, submitQuiz])

  // Track tab switches while quiz is active (assessment integrity)
  useEffect(() => {
    if (view !== 'quiz') return
    const onVis = () => {
      if (document.hidden) {
        setTabSwitches((n) => n + 1)
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [view])

  async function handleStartQuiz(skillName: string) {
    setStartingQuiz(true)
    setError(null)
    try {
      const started = await apiPost<SkillVerificationStartResponse>('/skills/verification/start', {
        skill_name: skillName,
      })
      setQuiz(started)
      setCurrentIdx(0)
      setSelections({})
      setTabSwitches(0)
      setRemainingSec(started.time_limit_sec)
      setQElapsedSec(0)
      qTimeAccumRef.current = {}
      const now = Date.now()
      quizStartMsRef.current = now
      qEnterMsRef.current = now
      submittedRef.current = false
      setModalSkill(null)
      setResult(null)
      setView('quiz')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setStartingQuiz(false)
    }
  }

  function goToQuestion(nextIdx: number) {
    if (!quiz || nextIdx < 0 || nextIdx >= quiz.questions.length || nextIdx === currentIdx) return
    flushCurrentQuestionTime()
    setCurrentIdx(nextIdx)
    qEnterMsRef.current = Date.now()
    const nextQ = quiz.questions[nextIdx]
    setQElapsedSec(Math.floor((qTimeAccumRef.current[nextQ.id] ?? 0) / 1000))
  }

  async function openHistory() {
    setView('history')
    try {
      const rows = await apiGet<SkillVerificationHistoryItem[]>('/skills/verification/history')
      setHistory(rows || [])
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const filteredSkills = (summary?.skills ?? []).filter((s) => {
    if (filter === 'verified') return s.verified
    if (filter === 'unverified') return !s.verified
    return true
  })

  const answeredCount = Object.keys(selections).length
  const activeQuestion = quiz?.questions[currentIdx] ?? null

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
      {/* Header */}
      {view !== 'quiz' && (
        <motion.div
          initial={reduce ? undefined : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto max-w-2xl text-center"
        >
          <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-mint/25 bg-mint/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-mint">
            <ShieldCheck className="h-3.5 w-3.5" /> Skill Verification
          </span>
          <h1 className="font-display text-4xl font-bold text-ink-fg md:text-5xl">
            Verify your <span className="text-gradient">profile skills</span>
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-ink-muted">
            Prove hands-on mastery of every skill you list. Complete a 10-question AI-generated
            timed test (Easy → Medium → Hard) in 10 minutes and score at least 85% to earn a
            Verified badge.
          </p>
        </motion.div>
      )}

      {error && (
        <div className="mx-auto mt-6 max-w-3xl rounded-xl border border-rose-soft/25 bg-rose-soft/10 px-4 py-3 text-sm text-rose-soft">
          {error}
        </div>
      )}

      {/* ─── OVERVIEW VIEW ─── */}
      {view === 'overview' && (
        <>
          {loading ? (
            <div className="glass-deep mt-10 flex items-center justify-center gap-2 rounded-3xl p-12 text-sm text-ink-muted">
              <span className="h-2 w-2 animate-pulse rounded-full bg-cyan-glow" /> Loading your skills…
            </div>
          ) : !summary || summary.total_skills === 0 ? (
            <div className="glass-deep mx-auto mt-10 max-w-xl rounded-3xl p-10 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-primary-400/25 bg-primary-500/12">
                <Layers className="h-6 w-6 text-primary-300" />
              </span>
              <h2 className="mt-4 font-display text-xl font-bold text-ink-fg">No skills on your profile yet</h2>
              <p className="mt-2 text-sm text-ink-muted">
                Add your skills in your profile first, then return here to take verification quizzes.
              </p>
              <Link
                href="/onboarding"
                className="mt-6 inline-flex h-11 items-center gap-2 rounded-xl bg-gradient-to-b from-primary-400 to-primary-600 px-6 text-sm font-semibold text-white"
              >
                Add skills to profile <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          ) : (
            <>
              {/* Progress Summary Card */}
              <motion.div
                initial={reduce ? undefined : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                className="glass-deep relative mt-10 overflow-hidden rounded-3xl p-6 sm:p-8"
              >
                <div aria-hidden className="absolute -left-16 -top-16 h-44 w-44 rounded-full bg-mint/12 blur-[70px]" />
                <div className="relative flex flex-col items-center justify-between gap-6 sm:flex-row">
                  <div className="text-center sm:text-left">
                    <h2 className="font-display text-2xl font-bold text-ink-fg">Verification progress</h2>
                    <p className="mt-1 text-sm text-ink-muted">
                      Click any skill below to launch a fresh, non-repeating 10-question assessment.
                    </p>
                    <div className="mt-5 flex flex-wrap justify-center gap-3 sm:justify-start">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-mint/25 bg-mint/10 px-3 py-1 text-xs font-semibold text-mint">
                        <CheckCircle2 className="h-3.5 w-3.5" /> {summary.verified_count} Verified
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-soft/25 bg-amber-soft/10 px-3 py-1 text-xs font-semibold text-amber-soft">
                        <ShieldAlert className="h-3.5 w-3.5" /> {summary.unverified_count} Not Verified
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-raised px-3 py-1 text-xs font-semibold text-ink-muted">
                        <Target className="h-3.5 w-3.5" /> Pass threshold: {summary.pass_threshold}%
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-5">
                    <div className="flex flex-col items-center">
                      <ScoreRing
                        value={summary.verification_rate}
                        size={104}
                        strokeWidth={9}
                        color={summary.verification_rate >= 70 ? 'mint' : summary.verification_rate >= 30 ? 'primary' : 'amber'}
                      />
                      <span className="mt-1.5 text-[11px] text-ink-faint">Skills verified</span>
                    </div>
                  </div>
                </div>
              </motion.div>

              {/* Filter Tabs + History */}
              <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-raised p-1">
                  {([
                    ['all', `All (${summary.total_skills})`],
                    ['unverified', `Not Verified (${summary.unverified_count})`],
                    ['verified', `Verified (${summary.verified_count})`],
                  ] as [FilterTab, string][]).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFilter(key)}
                      className={cn(
                        'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
                        filter === key
                          ? 'bg-primary-500/20 text-primary-700 dark:text-primary-300'
                          : 'text-ink-muted hover:text-ink-fg'
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <Button type="button" variant="secondary" onClick={openHistory}>
                  <History className="h-4 w-4" /> Past attempts
                </Button>
              </div>

              {/* Skill Cards Grid */}
              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredSkills.map((item) => (
                  <button
                    key={item.skill_name}
                    type="button"
                    onClick={() => setModalSkill(item)}
                    className={cn(
                      'glass group relative flex flex-col justify-between overflow-hidden rounded-2xl border p-5 text-left transition-all duration-300 hover:-translate-y-1 hover:shadow-glow',
                      item.verified
                        ? 'border-mint/30 hover:border-mint/60'
                        : 'border-border hover:border-primary-400/45'
                    )}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-display text-base font-bold text-ink-fg">{item.skill_name}</h3>
                        {item.verified ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-mint/30 bg-mint/12 px-2.5 py-0.5 text-[11px] font-semibold text-mint">
                            <ShieldCheck className="h-3 w-3" /> Verified
                          </span>
                        ) : (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-soft/30 bg-amber-soft/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-soft">
                            <ShieldAlert className="h-3 w-3" /> Not Verified
                          </span>
                        )}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                        {item.self_proficiency !== null && (
                          <span className="rounded-md bg-surface-raised px-2 py-0.5 ring-1 ring-inset ring-border">
                            Self-rated: {item.self_proficiency}/5
                          </span>
                        )}
                        {item.best_score !== null && (
                          <span className={cn(
                            'rounded-md px-2 py-0.5 font-semibold',
                            item.best_score >= 85 ? 'bg-mint/10 text-mint' : 'bg-primary-500/10 text-primary-300'
                          )}>
                            Best: {item.best_score}%
                          </span>
                        )}
                        {item.attempts_count > 0 && (
                          <span className="text-ink-faint">
                            {item.attempts_count} {item.attempts_count === 1 ? 'attempt' : 'attempts'}
                          </span>
                        )}
                      </div>
                      {item.mastery_tier && (
                        <p className="mt-2 text-xs font-medium text-ink-muted">{item.mastery_tier}</p>
                      )}
                    </div>

                    <div className="mt-5 flex items-center justify-between border-t border-border/60 pt-3 text-xs font-semibold">
                      <span className={item.verified ? 'text-mint' : 'text-primary-700 dark:text-primary-300'}>
                        {item.verified ? 'Retake to stay sharp' : 'Verify this skill'}
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink-fg" />
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {/* ─── VERIFY SKILL POPUP MODAL ─── */}
      {modalSkill && view === 'overview' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
          <motion.div
            initial={reduce ? undefined : { opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="glass-deep relative w-full max-w-lg rounded-3xl border border-border p-6 shadow-lift sm:p-8"
          >
            <button
              type="button"
              onClick={() => !startingQuiz && setModalSkill(null)}
              aria-label="Close modal"
              className="absolute right-4 top-4 rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-surface-raised hover:text-ink-fg"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-3">
              <span className={cn(
                'flex h-12 w-12 items-center justify-center rounded-2xl border',
                modalSkill.verified ? 'border-mint/30 bg-mint/12 text-mint' : 'border-primary-400/30 bg-primary-500/12 text-primary-300'
              )}>
                <ShieldCheck className="h-6 w-6" />
              </span>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-faint">Verify your skill</p>
                <h2 className="font-display text-2xl font-bold text-ink-fg">{modalSkill.skill_name}</h2>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-border bg-surface-raised p-3.5">
                <p className="flex items-center gap-1.5 font-semibold text-ink-fg">
                  <Sparkles className="h-3.5 w-3.5 text-primary-300" /> 10 Fresh Questions
                </p>
                <p className="mt-1 text-ink-muted">3 Easy · 4 Medium · 3 Hard. AI-generated so questions never repeat.</p>
              </div>
              <div className="rounded-xl border border-border bg-surface-raised p-3.5">
                <p className="flex items-center gap-1.5 font-semibold text-ink-fg">
                  <Clock className="h-3.5 w-3.5 text-cyan-glow" /> 10-Minute Timer
                </p>
                <p className="mt-1 text-ink-muted">Auto-submits at 00:00. Tracks your exact time per question.</p>
              </div>
              <div className="rounded-xl border border-border bg-surface-raised p-3.5">
                <p className="flex items-center gap-1.5 font-semibold text-ink-fg">
                  <Target className="h-3.5 w-3.5 text-mint" /> ≥ 85% to Verify
                </p>
                <p className="mt-1 text-ink-muted">Weighted by difficulty (Easy 1×, Medium 1.5×, Hard 2×).</p>
              </div>
              <div className="rounded-xl border border-border bg-surface-raised p-3.5">
                <p className="flex items-center gap-1.5 font-semibold text-ink-fg">
                  <Gauge className="h-3.5 w-3.5 text-amber-soft" /> Full Analytics
                </p>
                <p className="mt-1 text-ink-muted">Speed index, difficulty breakdown, weak topics &amp; explanations.</p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
              <Button type="button" variant="secondary" disabled={startingQuiz} onClick={() => setModalSkill(null)}>
                Cancel
              </Button>
              <Button type="button" loading={startingQuiz} onClick={() => handleStartQuiz(modalSkill.skill_name)}>
                {!startingQuiz && <Play className="h-4 w-4" />}
                {startingQuiz ? 'Generating 10 unique questions…' : 'Start verification quiz'}
              </Button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ─── LIVE TIMED QUIZ VIEW ─── */}
      {view === 'quiz' && quiz && activeQuestion && (
        <div className="mx-auto max-w-3xl">
          {/* Sticky Quiz Top Bar */}
          <div className="glass-deep sticky top-20 z-30 mb-6 rounded-2xl p-4 shadow-lift sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-faint">Verifying skill</p>
                <h2 className="font-display text-lg font-bold text-ink-fg">{quiz.skill_name}</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-raised px-3 py-1.5 text-xs font-semibold text-ink-muted">
                  <Timer className="h-3.5 w-3.5 text-cyan-glow" /> Q time: {formatClock(qElapsedSec)}
                </span>
                <span className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold tabular-nums',
                  remainingSec <= 60
                    ? 'animate-pulse border-rose-soft/40 bg-rose-soft/15 text-rose-soft'
                    : remainingSec <= 120
                      ? 'border-amber-soft/40 bg-amber-soft/12 text-amber-soft'
                      : 'border-mint/30 bg-mint/10 text-mint'
                )}>
                  <Clock className="h-3.5 w-3.5" /> {formatClock(remainingSec)}
                </span>
              </div>
            </div>

            {/* Progress bar + question pills */}
            <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-surface-raised">
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary-400 via-cyan-glow to-mint transition-all duration-300"
                style={{ width: `${((currentIdx + 1) / quiz.total_questions) * 100}%` }}
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {quiz.questions.map((q, idx) => {
                  const answered = selections[q.id] !== undefined
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => goToQuestion(idx)}
                      className={cn(
                        'flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold transition-all',
                        idx === currentIdx
                          ? 'bg-primary-500 text-white ring-2 ring-primary-400/50'
                          : answered
                            ? 'bg-mint/15 text-mint ring-1 ring-inset ring-mint/30'
                            : 'bg-surface-raised text-ink-muted ring-1 ring-inset ring-border hover:text-ink-fg'
                      )}
                    >
                      {idx + 1}
                    </button>
                  )
                })}
              </div>
              <span className="text-xs text-ink-muted">
                {answeredCount}/{quiz.total_questions} answered
              </span>
            </div>
          </div>

          {tabSwitches > 0 && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-soft/30 bg-amber-soft/10 px-3.5 py-2 text-xs text-amber-soft">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Stay on this tab during verification ({tabSwitches} tab {tabSwitches === 1 ? 'switch' : 'switches'} recorded).
            </div>
          )}

          {/* Active Question Card */}
          <motion.div
            key={activeQuestion.id}
            initial={reduce ? undefined : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="glass-deep rounded-3xl p-6 sm:p-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-ink-faint">
                Question {activeQuestion.index} of {quiz.total_questions} · {activeQuestion.topic}
              </span>
              <span className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase',
                difficultyBadgeClass(activeQuestion.difficulty)
              )}>
                <Flame className="h-3 w-3" /> {activeQuestion.difficulty}
              </span>
            </div>

            <h3 className="mt-4 text-lg font-semibold leading-relaxed text-ink-fg">
              {activeQuestion.question}
            </h3>

            <div className="mt-6 space-y-3">
              {activeQuestion.options.map((opt, idx) => {
                const selected = selections[activeQuestion.id] === idx
                const letter = ['A', 'B', 'C', 'D'][idx] ?? String(idx + 1)
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelections((prev) => ({ ...prev, [activeQuestion.id]: idx }))}
                    className={cn(
                      'flex w-full items-start gap-3.5 rounded-2xl border p-4 text-left text-sm transition-all',
                      selected
                        ? 'border-primary-400 bg-primary-500/15 text-ink-fg shadow-glow'
                        : 'border-border bg-surface-raised/70 text-ink-muted hover:border-primary-400/40 hover:text-ink-fg'
                    )}
                  >
                    <span className={cn(
                      'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold',
                      selected
                        ? 'bg-primary-500 text-white'
                        : 'border border-border bg-surface-raised text-ink-muted'
                    )}>
                      {letter}
                    </span>
                    <span className="pt-0.5 leading-relaxed">{opt}</span>
                  </button>
                )
              })}
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-5">
              <Button
                type="button"
                variant="secondary"
                disabled={currentIdx === 0 || submitting}
                onClick={() => goToQuestion(currentIdx - 1)}
              >
                <ArrowLeft className="h-4 w-4" /> Previous
              </Button>

              <div className="flex items-center gap-3">
                {currentIdx < quiz.questions.length - 1 ? (
                  <Button type="button" onClick={() => goToQuestion(currentIdx + 1)}>
                    Next <ArrowRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button type="button" loading={submitting} onClick={() => void submitQuiz()}>
                    <CheckCircle2 className="h-4 w-4" />
                    {submitting ? 'Analyzing score…' : 'Submit & verify'}
                  </Button>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* ─── RESULT & ANALYTICS VIEW ─── */}
      {view === 'result' && result && (
        <div className="mx-auto mt-10 max-w-4xl space-y-6">
          {/* Verdict Banner */}
          <motion.div
            initial={reduce ? undefined : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            className={cn(
              'glass-deep flex flex-col items-center gap-6 rounded-3xl border p-7 text-center sm:flex-row sm:text-left',
              result.passed ? 'border-mint/35' : 'border-amber-soft/35'
            )}
          >
            <span className={cn(
              'flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border',
              result.passed ? 'border-mint/35 bg-mint/15 text-mint' : 'border-amber-soft/35 bg-amber-soft/12 text-amber-soft'
            )}>
              {result.passed ? <ShieldCheck className="h-8 w-8" /> : <ShieldAlert className="h-8 w-8" />}
            </span>
            <div className="flex-1">
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <Badge variant={result.passed ? 'mint' : 'amber'}>
                  {result.passed ? 'Skill Verified' : 'Not Verified Yet'}
                </Badge>
                <span className="text-xs font-semibold text-ink-muted">{result.mastery_tier}</span>
              </div>
              <h2 className="mt-2 font-display text-2xl font-bold text-ink-fg">
                {result.skill_name} — {result.passed ? 'Verification passed!' : `Scored below ${result.pass_threshold}%`}
              </h2>
              <p className="mt-1.5 text-sm text-ink-muted">
                {result.correct_count}/{result.total_questions} correct (raw {result.raw_score}% · difficulty-weighted {result.weighted_score}%) in{' '}
                {formatClock(result.total_time_sec)} · Pace: <strong className="text-ink-fg">{result.pace_rating}</strong> · Suggested level:{' '}
                <strong className="text-ink-fg">{result.suggested_proficiency}/5</strong>
              </p>
              {result.integrity_note && (
                <p className="mt-1.5 text-xs text-amber-soft">{result.integrity_note}</p>
              )}
            </div>
            <div className="shrink-0">
              <ScoreRing
                value={result.final_score}
                size={104}
                strokeWidth={9}
                color={result.passed ? 'mint' : result.final_score >= 65 ? 'amber' : 'rose'}
              />
              <p className="mt-1 text-center text-[10px] text-ink-faint">Weighted score</p>
            </div>
          </motion.div>

          {/* Difficulty & Timing Breakdown */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {(['easy', 'medium', 'hard'] as const).map((diff) => {
              const d = result.difficulty_breakdown[diff]
              if (!d) return null
              return (
                <div key={diff} className="glass rounded-2xl p-5">
                  <div className="flex items-center justify-between">
                    <span className={cn(
                      'rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase',
                      difficultyBadgeClass(diff)
                    )}>
                      {diff}
                    </span>
                    <span className="text-xs text-ink-muted">{d.avg_time_sec}s avg/Q</span>
                  </div>
                  <p className="mt-3 font-display text-2xl font-bold text-ink-fg">
                    {d.correct}/{d.total} <span className="text-sm font-semibold text-ink-muted">({d.accuracy_pct}%)</span>
                  </p>
                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-surface-raised">
                    <div
                      className={cn(
                        'h-full rounded-full',
                        d.accuracy_pct >= 85 ? 'bg-mint' : d.accuracy_pct >= 60 ? 'bg-amber-soft' : 'bg-rose-soft'
                      )}
                      style={{ width: `${d.accuracy_pct}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>

          {/* Weak Topics */}
          {result.weak_topics.length > 0 && (
            <div className="glass rounded-2xl p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-faint">Topics to strengthen before retrying</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {result.weak_topics.map((t) => (
                  <span key={t} className="rounded-full border border-rose-soft/25 bg-rose-soft/10 px-3 py-1 text-xs font-medium text-rose-soft">
                    {t}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Question-by-Question Breakdown */}
          <div className="glass rounded-3xl p-6 sm:p-7">
            <h3 className="font-display text-lg font-bold text-ink-fg">Question-by-question review</h3>
            <div className="mt-4 space-y-4">
              {result.question_review.map((q) => (
                <div key={q.id} className="rounded-2xl border border-border bg-surface-raised/80 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="flex-1 text-sm font-semibold text-ink-fg">
                      Q{q.index}. {q.question}
                    </p>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase', difficultyBadgeClass(q.difficulty))}>
                        {q.difficulty}
                      </span>
                      <span className="rounded-full bg-surface-raised px-2 py-0.5 text-[11px] text-ink-muted ring-1 ring-inset ring-border">
                        {q.time_sec}s
                      </span>
                      {q.is_correct ? (
                        <CheckCircle2 className="h-4 w-4 text-mint" />
                      ) : (
                        <XCircle className="h-4 w-4 text-rose-soft" />
                      )}
                    </div>
                  </div>
                  <div className="mt-2.5 space-y-1 text-xs">
                    <p className={q.is_correct ? 'text-mint' : 'text-rose-soft'}>
                      <span className="font-semibold">Your answer: </span>
                      {q.selected_index !== null && q.options[q.selected_index] ? q.options[q.selected_index] : 'Skipped / Unanswered'}
                    </p>
                    {!q.is_correct && (
                      <p className="text-mint">
                        <span className="font-semibold">Correct answer: </span>
                        {q.options[q.correct_index]}
                      </p>
                    )}
                    <p className="pt-1 text-ink-muted">{q.explanation}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button type="button" variant="secondary" onClick={() => setView('overview')}>
              <ArrowLeft className="h-4 w-4" /> Back to all skills
            </Button>
            <Button type="button" loading={startingQuiz} onClick={() => handleStartQuiz(result.skill_name)}>
              <RotateCcw className="h-4 w-4" /> Retake with fresh questions
            </Button>
          </div>
        </div>
      )}

      {/* ─── HISTORY VIEW ─── */}
      {view === 'history' && (
        <div className="mx-auto mt-10 max-w-3xl">
          <div className="mb-6 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary-400/25 bg-primary-500/10">
                <Award className="h-5 w-5 text-primary-300" />
              </span>
              <div>
                <h2 className="font-display text-xl font-bold text-ink-fg">Past verification attempts</h2>
                <p className="text-xs text-ink-muted">Every completed skill quiz and score.</p>
              </div>
            </div>
            <Button type="button" variant="secondary" onClick={() => setView('overview')}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
          </div>

          {!history || history.length === 0 ? (
            <div className="glass-deep rounded-2xl p-8 text-center text-sm text-ink-muted">
              No completed skill verification attempts yet.
            </div>
          ) : (
            <div className="space-y-3">
              {history.map((h) => (
                <div key={h.attempt_id} className="glass flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 sm:p-5">
                  <div>
                    <p className="text-sm font-bold text-ink-fg">{h.skill_name}</p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {h.mastery_tier} · {formatClock(h.total_time_sec)} ·{' '}
                      {h.completed_at ? new Date(h.completed_at).toLocaleDateString() : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={cn(
                      'rounded-full border px-2.5 py-0.5 text-xs font-semibold',
                      h.passed ? 'border-mint/30 bg-mint/12 text-mint' : 'border-amber-soft/30 bg-amber-soft/10 text-amber-soft'
                    )}>
                      {h.passed ? 'Verified' : 'Not Verified'}
                    </span>
                    <span className="font-display text-lg font-bold text-ink-fg">{h.final_score}%</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
