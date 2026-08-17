'use client'

import { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { FileSearch, FileText, KeyRound, ScrollText, Wand2 } from 'lucide-react'
import { apiGet, apiPost, errorMessage } from '../../lib/api-client'
import type { ProfileOutput, ResumeAnalysis, ResumeUploadResult } from '../../lib/types'
import { Button } from '../../components/ui/button'
import { Textarea } from '../../components/ui/textarea'
import ResumeUploader from '../../components/features/resume-uploader'
import ScoreBreakdown from '../../components/features/score-breakdown'
import SuggestionList from '../../components/features/suggestion-list'
import { SkillChip } from '../../components/features/skill-chip'
import LoadingState from '../../components/features/loading-state'
import EmptyState from '../../components/features/empty-state'

export default function ResumePage() {
  const reduce = useReducedMotion()
  const [resumeText, setResumeText] = useState('')
  const [jobDescription, setJobDescription] = useState('')
  const [loading, setLoading] = useState(false)
  const [initialLoading, setInitialLoading] = useState(true)
  const [analysis, setAnalysis] = useState<ResumeAnalysis | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const [saved, profile] = await Promise.all([
          apiGet<ResumeAnalysis>('/resume/me').catch(() => null),
          apiGet<ProfileOutput>('/profiles/me').catch(() => null),
        ])
        if (!active) return
        if (saved) setAnalysis(saved)
        if (profile?.resume_text) setResumeText(profile.resume_text)
      } catch {
        /* first visit — no saved analysis */
      } finally {
        if (active) setInitialLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [])

  async function handleAnalyze(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      const res = await apiPost<ResumeAnalysis>('/resume/analyze', {
        resume_text: resumeText,
        job_description: jobDescription || null
      })
      setAnalysis(res)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  function handleParsed(result: ResumeUploadResult) {
    setResumeText(result.resume_text)
    setJobDescription('')
    setAnalysis(result.analysis)
    setError(null)
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
      <motion.div
        initial={reduce ? undefined : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto max-w-2xl text-center"
      >
        <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary-400/25 bg-primary-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-primary-300">
          <FileSearch className="h-3.5 w-3.5" /> Resume intelligence
        </span>
        <h1 className="font-display text-4xl font-bold text-ink-fg md:text-5xl">
          Score your resume <span className="text-gradient">like a recruiter</span>
        </h1>
        <p className="mx-auto mt-4 max-w-lg text-[15px] leading-relaxed text-ink-muted">
          Get an ATS-style score across five dimensions with concrete fixes — and optionally score against a real job description.
        </p>
      </motion.div>

      <motion.div
        initial={reduce ? undefined : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto mt-10 max-w-2xl"
      >
        <ResumeUploader onParsed={handleParsed} />
        <div className="my-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-white/8" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
            or paste your resume
          </span>
          <div className="h-px flex-1 bg-white/8" />
        </div>
      </motion.div>

      <motion.form
        onSubmit={handleAnalyze}
        initial={reduce ? undefined : { opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
        className="glass-deep relative mx-auto mt-10 overflow-hidden rounded-3xl p-6 shadow-lift sm:p-8"
      >
        <div aria-hidden className="absolute -left-16 -top-16 h-44 w-44 rounded-full bg-primary-500/15 blur-[70px]" />
        <div className="relative space-y-5">
          <Textarea
            label="Paste your resume text"
            id="resume"
            rows={7}
            value={resumeText}
            onChange={(e) => setResumeText(e.target.value)}
            placeholder="Paste the plain-text version of your resume — experience, education, skills…"
          />
          <Textarea
            label="Target job description (optional)"
            id="jobdesc"
            rows={4}
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder="Paste a job posting to score keyword match against this specific role…"
          />
          <div className="flex justify-end">
            <Button type="submit" loading={loading} className="w-full sm:w-auto">
              {!loading && <Wand2 className="h-4 w-4" />}
              {loading ? 'Scoring your resume…' : 'Analyze resume'}
            </Button>
          </div>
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
        {loading || initialLoading ? (
          <LoadingState rows={2} />
        ) : analysis ? (
          <div className="space-y-6">
            <ScoreBreakdown analysis={analysis} />

            {analysis.matched_keywords.length > 0 && (
              <motion.div
                initial={reduce ? undefined : { opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                className="glass rounded-3xl p-7 sm:p-8"
              >
                <div className="mb-4 flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-glow/25 bg-cyan-glow/10">
                    <KeyRound className="h-5 w-5 text-cyan-glow" />
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-bold text-ink-fg">Matched keywords</h3>
                    <p className="text-[13px] text-ink-muted">From your target job description</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {analysis.matched_keywords.map((k) => (
                    <SkillChip key={k} label={k} tone="match" />
                  ))}
                </div>
              </motion.div>
            )}

            {analysis.parsed_sections && Object.keys(analysis.parsed_sections).length > 0 && (
              <motion.div
                initial={reduce ? undefined : { opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
                className="glass rounded-3xl p-7 sm:p-8"
              >
                <div className="mb-4 flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-lavender/25 bg-lavender/10">
                    <ScrollText className="h-5 w-5 text-lavender" />
                  </span>
                  <div>
                    <h3 className="font-display text-lg font-bold text-ink-fg">Parsed sections</h3>
                    <p className="text-[13px] text-ink-muted">What the analyzer detected</p>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {Object.entries(analysis.parsed_sections).map(([key, value]) => (
                    <div key={key} className="rounded-xl border border-white/8 bg-white/3 p-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.1em] text-primary-300">{key}</p>
                      <p className="mt-1.5 line-clamp-3 text-[13px] leading-relaxed text-ink-muted">{value}</p>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}

            <SuggestionList suggestions={analysis.suggestions} />
          </div>
        ) : (
          <EmptyState
            icon={FileText}
            title="Ready to sharpen your resume?"
            description="Paste your resume above — we'll score it, break it down, and tell you exactly what to fix to beat the ATS."
          />
        )}
      </div>
    </div>
  )
}

