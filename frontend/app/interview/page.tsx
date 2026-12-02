'use client'

import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowLeft,
  AudioLines,
  Award,
  Bot,
  Briefcase,
  CheckCircle2,
  ChevronRight,
  FileCheck2,
  Lightbulb,
  MessageSquareText,
  Mic,
  MicOff,
  Play,
  Radio,
  Rocket,
  Send,
  SkipForward,
  Sparkles,
  Square,
  Target,
  TrendingUp,
  User,
  Volume2,
  VolumeX,
  Zap,
  XCircle,
  MinusCircle
} from 'lucide-react'
import { apiGet, apiPost, errorMessage } from '../../lib/api-client'
import type { InterviewMessage, InterviewReport, InterviewSession, ProfileOutput, RoleInfo } from '../../lib/types'
import { Button } from '../../components/ui/button'
import { Textarea } from '../../components/ui/textarea'
import { Badge } from '../../components/ui/badge'
import ScoreRing from '../../components/ui/score-ring'
import { cn } from '../../lib/utils'
import { useVoiceInterview } from '../../lib/use-voice'
import { useVoiceAgent } from '../../lib/use-voice-agent'
import { useAuth } from '../../lib/auth'

type View = 'setup' | 'live' | 'report' | 'reports'
type InterviewStyle = 'mixed' | 'technical' | 'behavioral'

export default function InterviewPage() {
  const reduce = useReducedMotion()
  const { token } = useAuth()
  const voice = useVoiceInterview()
  const agent = useVoiceAgent()

  const [view, setView] = useState<View>('setup')
  const [interviewMode, setInterviewMode] = useState<'text' | 'voice'>('text')
  const [selectedRoleId, setSelectedRoleId] = useState<string>('')
  const [interviewType, setInterviewType] = useState<InterviewStyle>('mixed')
  const [profile, setProfile] = useState<ProfileOutput | null>(null)
  const [roles, setRoles] = useState<RoleInfo[]>([])
  const [readAloud, setReadAloud] = useState(true)

  const [session, setSession] = useState<InterviewSession | null>(null)
  const [pastSessions, setPastSessions] = useState<InterviewSession[] | null>(null)
  const [pastLoading, setPastLoading] = useState(false)
  const [transcript, setTranscript] = useState<InterviewMessage[]>([])
  const [answer, setAnswer] = useState('')
  const [loading, setLoading] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [report, setReport] = useState<InterviewReport | null>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const submittingRef = useRef(false)
  const lastSpokenRef = useRef('')
  const [greetingDone, setGreetingDone] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function loadSetupContext() {
      try {
        const [prof, roleList] = await Promise.all([
          apiGet<ProfileOutput>('/profile').catch(() => null),
          apiGet<RoleInfo[]>('/content/roles').catch(() => []),
        ])
        if (cancelled) return
        if (prof) {
          setProfile(prof)
          if (prof.pinned_role) {
            setSelectedRoleId(prof.pinned_role)
          }
        }
        if (Array.isArray(roleList)) {
          setRoles(roleList)
        }

      } catch {
        /* non-blocking */
      }
    }
    void loadSetupContext()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [transcript, answer, voice.interim, agent.interimTranscript, loading, view])

  // Speak every new interviewer message in written mode when readAloud is enabled.
  useEffect(() => {
    if (view !== 'live' || interviewMode === 'voice' || !readAloud) return
    const last = [...transcript].reverse().find((m) => m.role === 'interviewer')
    if (last && last.content !== lastSpokenRef.current && !loading) {
      lastSpokenRef.current = last.content
      voice.speak(last.content)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transcript, loading, view, readAloud])

  async function handleStart(mode: 'text' | 'voice') {
    // Unlock browser TTS immediately inside the click gesture so Chrome/Edge never block audio.
    voice.unlockSpeech()
    setStarting(true)
    setError(null)
    agent.stop()
    voice.cancelSpeech()
    lastSpokenRef.current = ''
    setGreetingDone(false)
    try {
      const res = await apiPost<InterviewSession>('/interview/sessions', {
        role_id: selectedRoleId || null,
        interview_type: interviewType,
      })
      setSession(res)
      setTranscript(res.transcript || [])
      setAnswer('')
      setInterviewMode(mode)
      setView('live')
      if (mode === 'text') {
        setGreetingDone(true)
      }
      if (mode === 'voice' && agent.supported) {
        agent.start(
          res.id,
          {
            onTranscript: (messages) => {
              setTranscript(messages as InterviewMessage[])
            },
            onReply: () => {
              setLoading(false)
              setGreetingDone(true)
            },
            onReport: (payload) => {
              setTranscript((payload.transcript as InterviewMessage[]) || [])
              setReport(payload.report as unknown as InterviewReport)
              setView('report')
            },
            onError: (message) => {
              setError(message)
              setLoading(false)
            },
          },
          { initialText: res.current_question ?? undefined, token }
        )
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setStarting(false)
    }
  }

  async function submitAnswer(text: string) {
    if (!session || !text.trim()) return
    submittingRef.current = true
    setAnswer('')
    voice.clearFinal()
    setTranscript((t) => [...t, { role: 'candidate', content: text }])
    setLoading(true)
    setError(null)
    voice.cancelSpeech()
    try {
      const res = await apiPost<{ done: boolean; next_question: string | null; message?: string | null }>(
        `/interview/sessions/${session.id}/answer`,
        { answer: text }
      )
      if (res.done) {
        const finalized = await apiPost<InterviewSession>(`/interview/sessions/${session.id}/complete`, {})
        if (finalized.report) {
          setReport(finalized.report as unknown as InterviewReport)
        }
        setTranscript(finalized.transcript || [])
        setView('report')
      } else {
        setTranscript((t) => [...t, { role: 'interviewer', content: res.next_question ?? '' }])
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
      submittingRef.current = false
    }
  }

  async function handleFinishAndReport() {
    if (!session || finishing) return
    setFinishing(true)
    setError(null)
    agent.stop()
    voice.cancelSpeech()
    try {
      const finalized = await apiPost<InterviewSession>(`/interview/sessions/${session.id}/complete`, {})
      if (finalized.report) {
        setReport(finalized.report as unknown as InterviewReport)
      }
      setTranscript(finalized.transcript || [])
      setView('report')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setFinishing(false)
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const text = answer.trim()
    if (!text || voice.speaking) return
    submitAnswer(text)
  }

  function handleReset() {
    agent.stop()
    setSession(null)
    setTranscript([])
    setAnswer('')
    setReport(null)
    setError(null)
    setInterviewMode('text')
    setView('setup')
    voice.cancelSpeech()
    lastSpokenRef.current = ''
    setGreetingDone(false)
  }

  const interviewerCount = transcript.filter((m) => m.role === 'interviewer').length
  const candidateCount = transcript.filter((m) => m.role === 'candidate').length
  const isTextSpeaking = interviewMode === 'text' && readAloud && voice.speaking
  const isActive = interviewMode === 'voice'
    ? agent.state === 'listening' || agent.state === 'speaking' || agent.state === 'processing'
    : loading || isTextSpeaking

  const profileSkillsCount = profile?.skills?.length ?? 0
  const profileProjectsCount = profile?.projects?.length ?? 0
  const hasResume = Boolean(profile?.resume_text?.trim())

  async function openReports() {
    setView('reports')
    setPastLoading(true)
    try {
      const rows = await apiGet<InterviewSession[]>('/interview/sessions')
      setPastSessions(rows || [])
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setPastLoading(false)
    }
  }

  async function openSession(id: string) {
    try {
      const s = await apiGet<InterviewSession>(`/interview/sessions/${id}`)
      setSession(s)
      setTranscript(s.transcript || [])
      setReport(s.report as unknown as InterviewReport | null)
      setView('report')
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
      <motion.div
        initial={reduce ? undefined : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto max-w-2xl text-center"
      >
        <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary-400/25 bg-primary-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-primary-700 dark:text-primary-300">
          <Rocket className="h-3.5 w-3.5" /> AI agent interviews
        </span>
        <h1 className="font-display text-4xl font-bold text-ink-fg md:text-5xl">
          Talk to your <span className="text-gradient">AI interviewer</span>
        </h1>
        <p className="mx-auto mt-4 max-w-lg text-[15px] leading-relaxed text-ink-muted">
          A real conversational agent grounded in your profile, skills, projects, and resume that
          asks adaptive follow-ups and delivers an in-depth report.
        </p>
      </motion.div>

      {error && (
        <motion.p
          initial={reduce ? undefined : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="mx-auto mt-6 max-w-3xl rounded-xl border border-rose-soft/25 bg-rose-soft/8 px-4 py-3 text-sm text-rose-soft"
        >
          {error}
        </motion.p>
      )}



      {/* ─── SETUP VIEW ─── */}
      {view === 'setup' && (
        <>
          <div className="relative mx-auto mt-10 flex max-w-md items-center justify-center gap-1 rounded-full border border-border bg-surface-raised p-1">
            <button
              type="button"
              onClick={() => setView('setup')}
              className="flex-1 rounded-full px-4 py-2 text-sm font-semibold transition-colors bg-primary-500/20 text-primary-600 dark:text-primary-300"
            >
              New interview
            </button>
            <button
              type="button"
              onClick={openReports}
              className="flex-1 rounded-full px-4 py-2 text-sm font-semibold text-ink-muted transition-colors hover:text-ink-fg"
            >
              Past reports
            </button>
          </div>

          <motion.div
            initial={reduce ? undefined : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="glass-deep relative mx-auto mt-10 overflow-hidden rounded-3xl p-6 shadow-lift sm:p-8"
          >
            <div aria-hidden className="absolute -left-16 -top-16 h-44 w-44 rounded-full bg-primary-500/15 blur-[70px]" />

            {profile && (
              <div className="relative mb-6 flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-border bg-surface-raised/70 px-4 py-3 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5 font-semibold text-ink-fg">
                  <Sparkles className="h-3.5 w-3.5 text-mint" />
                  Grounded in {profile.name}&apos;s profile:
                </span>
                <span className="rounded-full bg-primary-500/10 px-2.5 py-0.5 text-primary-700 dark:text-primary-300">
                  {profileSkillsCount} skills
                </span>
                <span className="rounded-full bg-primary-500/10 px-2.5 py-0.5 text-primary-700 dark:text-primary-300">
                  {profileProjectsCount} projects
                </span>
                <span className={cn(
                  'rounded-full px-2.5 py-0.5',
                  hasResume ? 'bg-mint/10 text-mint' : 'bg-amber-soft/10 text-amber-soft'
                )}>
                  {hasResume ? 'Resume loaded' : 'No resume uploaded'}
                </span>
              </div>
            )}

            <div className="relative mb-7 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="target-role" className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-ink-faint">
                  <Briefcase className="h-3.5 w-3.5" /> Target role
                </label>
                <select
                  id="target-role"
                  value={selectedRoleId}
                  onChange={(e) => setSelectedRoleId(e.target.value)}
                  className="w-full rounded-xl border border-border bg-surface-raised px-3.5 py-2.5 text-sm text-ink-fg outline-none transition-colors focus:border-primary-400/60"
                >
                  <option value="">Auto — let interviewer ask me</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-ink-faint">
                  <Target className="h-3.5 w-3.5" /> Interview style
                </span>
                <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-border bg-surface-raised p-1">
                  {(['mixed', 'technical', 'behavioral'] as InterviewStyle[]).map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => setInterviewType(style)}
                      className={cn(
                        'rounded-lg px-2 py-1.5 text-xs font-semibold capitalize transition-colors',
                        interviewType === style
                          ? 'bg-primary-500/20 text-primary-700 dark:text-primary-300'
                          : 'text-ink-muted hover:text-ink-fg'
                      )}
                    >
                      {style}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <p className="relative text-center text-[13px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
              How would you like to interview?
            </p>

            <div className="relative mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => handleStart('text')}
                disabled={starting}
                className="group glass relative overflow-hidden rounded-2xl border border-border p-8 text-left transition-all duration-300 hover:border-primary-400/40 hover:shadow-glow"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-primary-400/25 bg-primary-500/10 transition-colors group-hover:bg-primary-500/20">
                  <MessageSquareText className="h-7 w-7 text-primary-700 dark:text-primary-300" />
                </div>
                <h3 className="mt-5 text-lg font-bold text-ink-fg">Text interview</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                  The interviewer speaks each question aloud and waits for you to listen before you
                  type your answer, grounded in your profile, projects, and resume.
                </p>
                <div className="mt-5 flex items-center gap-1.5 text-xs font-semibold text-primary-700 dark:text-primary-300">
                  Start <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleStart('voice')}
                disabled={starting || !agent.supported}
                className={cn(
                  'group glass relative overflow-hidden rounded-2xl border p-8 text-left transition-all duration-300',
                  agent.supported
                    ? 'border-white/10 hover:border-mint/40 hover:shadow-glow'
                    : 'border-border opacity-60 cursor-not-allowed'
                )}
              >
                <div className={cn(
                  'flex h-14 w-14 items-center justify-center rounded-2xl border transition-colors',
                  agent.supported
                    ? 'border-mint/25 bg-mint/10 group-hover:bg-mint/20'
                    : 'border-border bg-surface-raised'
                )}>
                  {agent.supported ? <AudioLines className="h-7 w-7 text-mint" /> : <MicOff className="h-7 w-7 text-ink-muted" />}
                </div>
                <h3 className="mt-5 text-lg font-bold text-ink-fg">
                  Voice interview {agent.supported ? '' : '(not supported)'}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">
                  {agent.supported
                    ? 'Natural back-and-forth voice interview: the agent finishes speaking before opening your mic so you can answer comfortably.'
                    : 'Your browser doesn\'t support mic recording. Use Chrome or Edge for voice.'}
                </p>
                {agent.supported && (
                  <div className="mt-5 flex items-center gap-1.5 text-xs font-semibold text-mint">
                    Start <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </div>
                )}
              </button>
            </div>

            {starting && (
              <p className="relative mt-6 text-center text-sm text-ink-muted">
                <span className="mr-2 inline-block h-2 w-2 animate-pulse rounded-full bg-cyan-glow" />
                Setting up your personalized interview…
              </p>
            )}
          </motion.div>
        </>
      )}

      {/* ─── PAST REPORTS ─── */}
      {view === 'reports' && (
        <div className="mx-auto mt-10 max-w-3xl">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-mint/25 bg-mint/10">
                <Award className="h-5 w-5 text-mint" />
              </span>
              <div>
                <h2 className="font-display text-xl font-bold text-ink-fg">Past interview reports</h2>
                <p className="text-xs text-ink-muted">Every completed interview, with its score and full breakdown.</p>
              </div>
            </div>
            <Button type="button" variant="secondary" onClick={() => setView('setup')}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
          </div>

          {pastLoading ? (
            <div className="glass flex items-center justify-center gap-2 rounded-2xl p-8 text-sm text-ink-muted">
              <span className="h-2 w-2 animate-pulse rounded-full bg-cyan-glow" /> Loading your interviews…
            </div>
          ) : !pastSessions || pastSessions.length === 0 ? (
            <div className="glass-deep rounded-2xl p-8 text-center">
              <p className="text-sm text-ink-muted">No completed interviews yet.</p>
              <p className="mt-1 text-xs text-ink-faint">Take your first mock interview to see a report here.</p>
              <Button type="button" onClick={() => setView('setup')} className="mt-5">
                <Play className="h-4 w-4" /> Start an interview
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {pastSessions.map((s) => {
                const score = (s.report as Record<string, unknown> | null)?.overall_score
                const scoreNum = typeof score === 'number' ? Math.round(score) : null
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => openSession(s.id)}
                    className="glass group flex w-full items-center justify-between gap-4 rounded-2xl p-4 text-left transition-colors hover:border-primary-400/40 sm:p-5"
                  >
                    <div className="flex min-w-0 items-center gap-4">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-raised text-sm font-bold text-primary-700 dark:text-primary-300">
                        {s.role_title?.charAt(0) ?? 'I'}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink-fg">{s.role_title ?? 'Interview'}</p>
                        <p className="mt-0.5 text-xs capitalize text-ink-muted">
                          {s.interview_type} interview ·{' '}
                          {s.completed_at ? new Date(s.completed_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'in progress'}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      {scoreNum !== null && (
                        <span className={cn(
                          'flex h-11 w-11 items-center justify-center rounded-xl text-sm font-bold ring-1 ring-inset',
                          scoreNum >= 80 ? 'bg-mint/10 text-mint ring-mint/20' :
                           scoreNum >= 60 ? 'bg-primary-500/10 text-primary-700 dark:text-primary-300 ring-primary-400/20' :
                          'bg-rose-soft/10 text-rose-soft ring-rose-soft/20'
                        )}>
                          {scoreNum}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                        View <ArrowLeft className="h-3.5 w-3.5 rotate-180 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* ─── LIVE VIEW ─── */}
      {view === 'live' && session && (
        <div className="mx-auto mt-10 max-w-3xl">
          <div className="glass-deep mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 sm:p-5">
            <div className="flex items-center gap-3">
              <span className={cn('relative flex h-11 w-11 items-center justify-center rounded-xl border', isActive ? 'border-rose-soft/40 bg-rose-soft/15' : 'border-primary-400/25 bg-primary-500/12')}>
                <Bot className="h-5 w-5 text-primary-300" />
                {isActive && <span className="absolute -right-0.5 -top-0.5 flex h-3 w-3">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-soft opacity-75" />
                  <span className="relative inline-flex h-3 w-3 rounded-full bg-rose-soft" />
                </span>}
              </span>
              <div>
                <p className="text-sm font-bold text-ink-fg">{session.role_title ?? 'Personalized Interview'}</p>
                <p className="text-xs capitalize text-ink-muted">{session.interview_type ?? 'mixed'} · AI interview in progress</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Badge variant={isActive ? 'rose' : 'mint'}>
                <Radio className={cn('h-3 w-3', isActive && 'animate-pulse')} />
                {interviewMode === 'voice'
                  ? (agent.state === 'connecting' ? 'Connecting…' :
                     agent.state === 'listening' ? 'Your turn (Mic open)' :
                     agent.state === 'processing' ? 'Thinking…' :
                     agent.state === 'speaking' ? 'Interviewer speaking…' : 'Live')
                  : (loading ? 'Thinking…' :
                     isTextSpeaking ? 'Interviewer speaking…' : 'Your turn')}
              </Badge>
              <span className="rounded-full bg-surface-raised px-3 py-1.5 text-xs font-semibold text-ink-muted ring-1 ring-inset ring-border">
                Q {interviewerCount}
              </span>
              {interviewMode === 'text' && (
                <button
                  type="button"
                  onClick={() => {
                    if (readAloud) voice.cancelSpeech()
                    setReadAloud((v) => !v)
                  }}
                  title={readAloud ? 'Mute interviewer voice' : 'Unmute interviewer voice'}
                  className="inline-flex items-center gap-1 rounded-full bg-surface-raised px-2.5 py-1.5 text-xs font-semibold text-ink-muted ring-1 ring-inset ring-border transition-colors hover:text-ink-fg"
                >
                  {readAloud ? <Volume2 className="h-3.5 w-3.5 text-mint" /> : <VolumeX className="h-3.5 w-3.5" />}
                </button>
              )}
              {candidateCount > 0 && (
                <button
                  type="button"
                  onClick={handleFinishAndReport}
                  disabled={finishing || loading}
                  className="inline-flex items-center gap-1.5 rounded-full bg-mint/15 px-3 py-1.5 text-xs font-semibold text-mint ring-1 ring-inset ring-mint/25 transition-colors hover:bg-mint/25 disabled:opacity-50"
                >
                  <FileCheck2 className="h-3.5 w-3.5" />
                  {finishing ? 'Generating…' : 'Finish & Report'}
                </button>
              )}
              <button onClick={handleReset} className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted transition-colors hover:text-rose-soft">
                <ArrowLeft className="h-3.5 w-3.5" /> Exit
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {transcript.map((msg, idx) => (
              <div key={idx} className={cn('flex', msg.role === 'interviewer' ? 'justify-start' : 'justify-end')}>
                <div
                  className={cn(
                    'max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed',
                    msg.role === 'interviewer'
                      ? 'glass border-border text-ink-fg'
                      : 'border border-primary-400/25 bg-primary-500/15 text-ink-fg'
                  )}
                >
                  <div className="mb-1 flex items-center justify-between gap-3">
                    <p className={cn('flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide', msg.role === 'interviewer' ? 'text-primary-700 dark:text-primary-300' : 'text-mint')}>
                      {msg.role === 'interviewer' ? <Bot className="h-3 w-3" /> : <User className="h-3 w-3" />}
                      {msg.role === 'interviewer' ? 'Interviewer' : 'You'}
                    </p>
                    {msg.role === 'interviewer' && interviewMode === 'text' && (
                      <button
                        type="button"
                        onClick={() => voice.speak(msg.content)}
                        title="Replay question audio"
                        className="text-ink-faint transition-colors hover:text-primary-400"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {msg.content}
                </div>
              </div>
            ))}
            {interviewMode === 'voice' && agent.interimTranscript && (
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl border border-dashed border-primary-400/35 bg-primary-500/8 px-4 py-3 text-sm italic text-ink-muted">
                  <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-mint">
                    <Mic className="h-3 w-3 animate-pulse" /> Speaking…
                  </p>
                  {agent.interimTranscript}
                </div>
              </div>
            )}
            {greetingDone && (loading || agent.state === 'processing') && (
              <div className="flex justify-start">
                <div className="glass max-w-[85%] rounded-2xl px-4 py-3 text-sm text-ink-muted">
                  <span className="flex items-center gap-2">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-cyan-glow" />
                    Thinking about what you said…
                  </span>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {interviewMode === 'voice' ? (
            <div className="glass-deep mt-6 rounded-2xl p-6 text-center">
              <span
                className={cn(
                  'relative mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border',
                  agent.state === 'listening' ? 'border-mint/45 bg-mint/15' :
                  agent.state === 'speaking' ? 'border-cyan-glow/40 bg-cyan-glow/15' :
                  'border-primary-400/25 bg-primary-500/12'
                )}
              >
                {agent.state === 'speaking'
                  ? <Volume2 className="h-7 w-7 text-cyan-glow" />
                  : agent.state === 'listening'
                    ? <Mic className="h-7 w-7 text-mint" />
                    : <MicOff className="h-7 w-7 text-ink-muted" />}
                {(agent.state === 'listening' || agent.state === 'speaking') && (
                  <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5">
                    <span className={cn(
                      'absolute inline-flex h-full w-full animate-ping rounded-full opacity-75',
                      agent.state === 'listening' ? 'bg-mint' : 'bg-cyan-glow'
                    )} />
                    <span className={cn(
                      'relative inline-flex h-3.5 w-3.5 rounded-full',
                      agent.state === 'listening' ? 'bg-mint' : 'bg-cyan-glow'
                    )} />
                  </span>
                )}
              </span>
              <p className="mt-4 text-sm font-semibold text-ink-fg">
                {agent.state === 'listening' ? 'Your turn — microphone is open, go ahead and speak' :
                 agent.state === 'processing' ? 'Thinking about your answer… (mic paused)' :
                 agent.state === 'speaking' ? 'Interviewer is speaking… (mic will open when finished)' :
                 agent.state === 'connecting' ? 'Connecting to voice agent…' :
                 'Starting voice agent…'}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                {agent.state === 'speaking'
                  ? 'Listen to the full question, or click below to interrupt and answer immediately.'
                  : agent.state === 'listening'
                    ? 'Pause briefly when done speaking, or click Send Answer Now.'
                    : 'Your microphone stays muted while the interviewer thinks and speaks.'}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                {agent.state === 'speaking' && (
                  <Button type="button" variant="secondary" onClick={agent.skipSpeaking}>
                    <SkipForward className="h-4 w-4" /> Interrupt &amp; answer now
                  </Button>
                )}
                {agent.state === 'listening' && agent.interimTranscript && (
                  <Button type="button" onClick={agent.commitAnswerNow}>
                    <Send className="h-4 w-4" /> Send answer now
                  </Button>
                )}
                {candidateCount > 0 && (
                  <Button type="button" onClick={handleFinishAndReport} loading={finishing}>
                    <FileCheck2 className="h-4 w-4" /> Finish &amp; get report
                  </Button>
                )}
                <Button type="button" variant="danger" onClick={handleReset}>
                  <Square className="h-4 w-4" /> Exit
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6">
              {isTextSpeaking && (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cyan-glow/30 bg-cyan-glow/10 px-4 py-2.5 text-xs text-ink-fg">
                  <span className="flex items-center gap-2 font-medium">
                    <Volume2 className="h-4 w-4 animate-pulse text-cyan-glow" />
                    Interviewer is speaking… answer box will unlock when finished.
                  </span>
                  <button
                    type="button"
                    onClick={() => voice.cancelSpeech()}
                    className="inline-flex items-center gap-1 rounded-lg bg-surface-raised px-2.5 py-1 font-semibold text-primary-700 dark:text-primary-300 ring-1 ring-inset ring-border hover:text-ink-fg"
                  >
                    <SkipForward className="h-3.5 w-3.5" /> Skip &amp; reply now
                  </button>
                </div>
              )}
              <div className={cn(
                'rounded-2xl border border-border bg-surface-raised p-4 transition-colors focus-within:border-primary-400/60',
                isTextSpeaking && 'opacity-65'
              )}>
                <Textarea
                  label="Your answer"
                  id="answer"
                  rows={3}
                  disabled={isTextSpeaking || loading}
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && answer.trim() && !loading && !isTextSpeaking) {
                      e.preventDefault()
                      submitAnswer(answer.trim())
                    }
                  }}
                  placeholder={
                    isTextSpeaking
                      ? 'Listening to interviewer… (or click "Skip & reply now" above)'
                      : 'Type your answer here (Ctrl+Enter to send). Be specific — mention skills, projects, and outcomes…'
                  }
                />
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <span className="text-xs text-ink-faint">
                    {isTextSpeaking ? 'Waiting for interviewer to finish speaking' : 'Press Ctrl+Enter to send'}
                  </span>
                  <div className="flex-1" />
                  <Button type="submit" loading={loading} disabled={!answer.trim() || loading || isTextSpeaking} className="w-full sm:w-auto">
                    {!loading && <Send className="h-4 w-4" />}
                    {loading ? 'Sending…' : 'Send answer'}
                  </Button>
                </div>
              </div>
            </form>
          )}
        </div>
      )}

      {/* ─── REPORT VIEW ─── */}
      {view === 'report' && report && (
        <div className="mx-auto mt-10 max-w-3xl space-y-6">
          <motion.div
            initial={reduce ? undefined : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            className="glass-deep flex flex-col items-center gap-5 rounded-3xl p-8 text-center sm:flex-row sm:text-left"
          >
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-mint/30 bg-mint/12">
              <Award className="h-8 w-8 text-mint" />
            </span>
            <div className="flex-1">
              <h3 className="font-display text-xl font-bold text-ink-fg">Interview complete</h3>
              {report.verdict && (
                <p className="mt-1 text-sm font-semibold text-primary-700 dark:text-primary-300">Verdict: {report.verdict}</p>
              )}
              {report.readiness_level && (
                <p className="mt-0.5 text-xs text-ink-muted">{report.readiness_level}</p>
              )}
              {report.summary && <p className="mt-2 text-sm leading-relaxed text-ink-muted">{report.summary}</p>}
              {report.resume_alignment && (
                <p className="mt-2 text-xs text-ink-faint">
                  <span className="font-semibold text-ink-fg">Resume alignment: </span>
                  {report.resume_alignment}
                </p>
              )}
            </div>
            <div className="shrink-0">
              <ScoreRingMini value={report.overall_score} size={100} />
              <p className="mt-1 text-center text-[10px] text-ink-faint">Overall</p>
            </div>
          </motion.div>

          <motion.div
            initial={reduce ? undefined : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.06 }}
            className="glass rounded-3xl p-6 sm:p-7"
          >
            <div className="mb-5 flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary-400/25 bg-primary-500/10">
                <TrendingUp className="h-5 w-5 text-primary-700 dark:text-primary-300" />
              </span>
              <h4 className="font-display text-lg font-bold text-ink-fg">Competency scores</h4>
            </div>
            <div className="space-y-4">
              {Object.entries(report.competencies).map(([key, value]) => (
                <div key={key}>
                  <div className="mb-1.5 flex items-center justify-between">
                    <p className="text-sm font-medium text-ink-fg capitalize">{key.replace(/_/g, ' ')}</p>
                    <p className={cn(
                      'text-sm font-bold',
                      value >= 80 ? 'text-mint' : value >= 60 ? 'text-primary-700 dark:text-primary-300' : value >= 40 ? 'text-amber-soft' : 'text-rose-soft'
                    )}>
                      {Math.round(value)}<span className="text-xs text-ink-muted">/100</span>
                    </p>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-raised">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${value}%` }}
                      transition={{ duration: 0.8, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
                      className={cn(
                        'h-full rounded-full',
                        value >= 80 ? 'bg-mint' : value >= 60 ? 'bg-primary-400' : value >= 40 ? 'bg-amber-soft' : 'bg-rose-soft'
                      )}
                    />
                  </div>
                </div>
              ))}
            </div>
          </motion.div>

          {report.interview_insights && (
            <motion.div
              initial={reduce ? undefined : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.10 }}
              className="glass rounded-3xl p-6 sm:p-7"
            >
              <div className="mb-4 flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-glow/25 bg-cyan-glow/10">
                  <Lightbulb className="h-5 w-5 text-cyan-glow" />
                </span>
                <h4 className="font-display text-lg font-bold text-ink-fg">Interview insights</h4>
              </div>
              <div className="space-y-3 text-sm">
                {report.interview_insights.what_went_well && (
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-mint" />
                    <p><span className="font-semibold text-mint">What went well: </span><span className="text-ink-muted">{report.interview_insights.what_went_well}</span></p>
                  </div>
                )}
                {report.interview_insights.what_to_improve && (
                  <div className="flex items-start gap-2">
                    <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-soft" />
                    <p><span className="font-semibold text-amber-soft">What to improve: </span><span className="text-ink-muted">{report.interview_insights.what_to_improve}</span></p>
                  </div>
                )}
                {report.interview_insights.surprising_moments && (
                  <div className="flex items-start gap-2">
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary-300" />
                    <p><span className="font-semibold text-primary-700 dark:text-primary-300">Notable moments: </span><span className="text-ink-muted">{report.interview_insights.surprising_moments}</span></p>
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {report.question_breakdown && report.question_breakdown.length > 0 && (
            <motion.div
              initial={reduce ? undefined : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.14 }}
              className="glass rounded-3xl p-6 sm:p-7"
            >
              <div className="mb-5 flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-lavender/25 bg-lavender/10">
                  <MessageSquareText className="h-5 w-5 text-lavender" />
                </span>
                <h4 className="font-display text-lg font-bold text-ink-fg">Question-by-question review</h4>
              </div>
              <div className="space-y-4">
                {report.question_breakdown.map((review, i) => (
                  <div key={i} className="rounded-xl border border-border bg-surface-raised p-4">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-semibold text-ink-fg">Q{i + 1}. {review.question}</p>
                      <div className="flex shrink-0 items-center gap-2">
                        {review.correctness && (
                          <span className={cn(
                            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase',
                            review.correctness === 'correct' && 'bg-mint/15 text-mint',
                            review.correctness === 'partially_correct' && 'bg-amber-soft/15 text-amber-soft',
                            review.correctness === 'incorrect' && 'bg-rose-soft/15 text-rose-soft'
                          )}>
                            {review.correctness === 'correct' ? <CheckCircle2 className="h-2.5 w-2.5" /> :
                             review.correctness === 'partially_correct' ? <MinusCircle className="h-2.5 w-2.5" /> :
                             <XCircle className="h-2.5 w-2.5" />}
                            {review.correctness === 'correct' ? 'Correct' : review.correctness === 'partially_correct' ? 'Partial' : 'Incorrect'}
                          </span>
                        )}
                        <ScoreRingMini value={review.score} size={36} />
                      </div>
                    </div>
                    {review.candidate_answer && (
                      <p className="mt-1.5 text-xs text-ink-faint italic">&ldquo;{review.candidate_answer}&rdquo;</p>
                    )}
                    <p className="mt-2 text-sm text-ink-muted">{review.evaluation}</p>
                    <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                      <p className="flex items-start gap-1.5 text-mint">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {review.strengths}
                      </p>
                      <p className="flex items-start gap-1.5 text-rose-soft">
                        <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {review.improvements}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}

          <div className="grid gap-5 sm:grid-cols-2">
            <motion.div
              initial={reduce ? undefined : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.18 }}
              className="glass rounded-3xl p-6 sm:p-7"
            >
              <div className="mb-4 flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-mint/25 bg-mint/10">
                  <CheckCircle2 className="h-5 w-5 text-mint" />
                </span>
                <h4 className="font-display text-lg font-bold text-ink-fg">Strengths</h4>
              </div>
              <ul className="space-y-2.5">
                {report.strengths.map((s, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-ink-muted">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-mint" />
                    {s}
                  </li>
                ))}
              </ul>
            </motion.div>
            <motion.div
              initial={reduce ? undefined : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.22 }}
              className="glass rounded-3xl p-6 sm:p-7"
            >
              <div className="mb-4 flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-soft/25 bg-rose-soft/10">
                  <Target className="h-5 w-5 text-rose-soft" />
                </span>
                <h4 className="font-display text-lg font-bold text-ink-fg">Areas to improve</h4>
              </div>
              <ul className="space-y-2.5">
                {report.gaps.map((g, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-ink-muted">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-soft" />
                    {g}
                  </li>
                ))}
              </ul>
            </motion.div>
          </div>

          {report.suggestions.length > 0 && (
            <motion.div
              initial={reduce ? undefined : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.26 }}
              className="glass rounded-3xl p-6 sm:p-7"
            >
              <div className="mb-4 flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-glow/25 bg-cyan-glow/10">
                  <Zap className="h-5 w-5 text-cyan-glow" />
                </span>
                <h4 className="font-display text-lg font-bold text-ink-fg">Action plan</h4>
              </div>
              <ol className="space-y-3">
                {report.suggestions.map((s, i) => (
                  <li key={i} className="flex items-start gap-3 text-sm text-ink-muted">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-cyan-glow/15 text-[10px] font-bold text-cyan-glow">
                      {i + 1}
                    </span>
                    {s}
                  </li>
                ))}
              </ol>
            </motion.div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button type="button" onClick={handleReset} variant="secondary">
              <Rocket className="h-4 w-4" /> Take another interview
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

function ScoreRingMini({ value, size = 100 }: { value: number; size?: number }) {
  const color = value >= 80 ? 'mint' : value >= 60 ? 'primary' : value >= 40 ? 'amber' : 'rose'
  return (
    <div className="flex flex-col items-center">
      <ScoreRing value={value} size={size} strokeWidth={size > 50 ? 10 : 5} color={color} />
    </div>
  )
}
