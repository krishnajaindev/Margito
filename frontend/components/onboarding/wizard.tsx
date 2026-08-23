'use client'

import { useEffect, useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Banknote,
  BarChart3,
  BrainCircuit,
  Briefcase,
  Check,
  CheckCircle2,
  Cloud,
  Code2,
  Database,
  GraduationCap,
  HeartPulse,
  Link2,
  ExternalLink,
  Globe,
  Palette,
  PartyPopper,
  Plus,
  Rocket,
  Shield,
  Sparkles,
  Target,
  TrendingUp,
  Trash2,
  UploadCloud,
  User,
  Wrench
} from 'lucide-react'
import { apiGet, apiPost, apiPut, errorMessage } from '../../lib/api-client'
import type { ProfileInput, ProfileOutput, ProjectItem, ResumeUploadResult } from '../../lib/types'
import { useAuth } from '../../lib/auth'
import { Input } from '../ui/input'
import { Textarea } from '../ui/textarea'
import SkillInput, { type TaggedSkill } from './skill-input'
import ChoiceCards from './choice-cards'
import MultiSelect from './multi-select'
import TagInput from './tag-input'
import RolePicker from './role-picker'
import ResumeUploader from '../features/resume-uploader'
import ResumeExtractPreview from './resume-extract-preview'
import ScoreBreakdown from '../features/score-breakdown'
import { cn } from '../../lib/utils'

/* ------------------------------------------------------------------ */
/* Options                                                             */
/* ------------------------------------------------------------------ */

const CAREER_STAGES = [
  { value: 'student', label: 'Student', description: 'Currently studying in school, college or a bootcamp.', icon: GraduationCap },
  { value: 'fresher', label: 'Fresh graduate', description: 'Recently graduated and looking for your first role.', icon: Rocket },
  { value: 'working_professional', label: 'Working professional', description: 'Employed and looking to grow or level up.', icon: Briefcase },
  { value: 'career_switcher', label: 'Career switcher', description: 'Moving from a different field or role.', icon: TrendingUp },
  { value: 'returning', label: 'Returning to work', description: 'Back after a break, gap or relocation.', icon: Activity }
]

const EDUCATION_LEVELS = [
  'High School',
  'Diploma / Certificate',
  "Bachelor's degree",
  "Master's degree",
  'PhD / Doctorate',
  'Bootcamp / Self-taught',
  'Other'
]

const WORK_MODES = ['Remote', 'Hybrid', 'On-site', 'Flexible']
const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Freelance', 'Contract', 'Internship']
const SENIORITIES = ['Entry', 'Junior', 'Mid', 'Senior', 'Lead / Staff']
const AVAILABILITIES = ['Immediately', 'Within a month', 'Within 3 months', 'Just exploring']

const INTERESTS = [
  { key: 'Software Engineering', icon: Code2, color: 'text-primary-300' },
  { key: 'Data & AI', icon: Database, color: 'text-cyan-glow' },
  { key: 'Cloud & Infrastructure', icon: Cloud, color: 'text-sky-soft' },
  { key: 'Product & Design', icon: Palette, color: 'text-lavender' },
  { key: 'Marketing & Growth', icon: TrendingUp, color: 'text-amber-soft' },
  { key: 'Business & Analytics', icon: BarChart3, color: 'text-mint' },
  { key: 'Cybersecurity', icon: Shield, color: 'text-rose-soft' },
  { key: 'Finance & Accounting', icon: Banknote, color: 'text-primary-600 dark:text-primary-300' },
  { key: 'Healthcare & Life Sciences', icon: HeartPulse, color: 'text-primary-700 dark:text-primary-100' },
  { key: 'Emerging Tech', icon: BrainCircuit, color: 'text-mint' }
]

const STEPS = [
  { id: 'resume', label: 'Resume', icon: UploadCloud },
  { id: 'about', label: 'About you', icon: User },
  { id: 'education', label: 'Education', icon: GraduationCap },
  { id: 'skills', label: 'Skills', icon: Wrench },
  { id: 'interests', label: 'Interests & work', icon: Sparkles },
  { id: 'goals', label: 'Goals', icon: Target },
  { id: 'story', label: 'Experience', icon: Briefcase },
  { id: 'extras', label: 'Extras', icon: Link2 },
  { id: 'review', label: 'Review', icon: CheckCircle2 }
]

interface WizardState {
  name: string
  career_stage: string
  years_of_experience: string
  current_job_title: string
  education_level: string
  field_of_study: string
  education_institution: string
  graduation_year: string
  skills: TaggedSkill[]
  interests: string[]
  work_mode: string[]
  employment_type: string[]
  target_seniority: string
  availability: string
  target_role: string | null
  career_goal: string
  resume_text: string
  projects: ProjectItem[]
  certifications: string[]
  languages: string[]
  links: { linkedin: string; github: string; portfolio: string }
  location: string
  summary: string
  experience: string[]
  email: string
  phone: string
  achievements: string[]
  leadership: string[]
  training: string[]
  publications: string[]
  volunteer: string[]
  coursework: string[]
  competitions: string[]
}

const initialState: WizardState = {
  name: '',
  career_stage: '',
  years_of_experience: '',
  current_job_title: '',
  education_level: '',
  field_of_study: '',
  education_institution: '',
  graduation_year: '',
  skills: [],
  interests: [],
  work_mode: [],
  employment_type: [],
  target_seniority: '',
  availability: '',
  target_role: null,
  career_goal: '',
  resume_text: '',
  projects: [],
  certifications: [],
  languages: [],
  links: { linkedin: '', github: '', portfolio: '' },
  location: '',
  summary: '',
  experience: [],
  email: '',
  phone: '',
  achievements: [],
  leadership: [],
  training: [],
  publications: [],
  volunteer: [],
  coursework: [],
  competitions: [],
}

/* ------------------------------------------------------------------ */

export default function OnboardingWizard() {
  const reduce = useReducedMotion()
  const { user, refreshProfile } = useAuth()
  const [step, setStep] = useState(0)
  const [form, setForm] = useState<WizardState>({ ...initialState, name: user?.name ?? '' })
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<ProfileOutput | null>(null)
  const [existing, setExisting] = useState(false)
  const [extracted, setExtracted] = useState<ResumeUploadResult | null>(null)
  const [applied, setApplied] = useState(false)

  useEffect(() => {
    let active = true
    apiGet<ProfileOutput>('/profiles/me')
      .then((p) => {
        if (!active) return
        setExisting(true)
        setForm({
          name: p.name || user?.name || '',
          career_stage: p.career_stage || '',
          years_of_experience: p.years_of_experience != null ? String(p.years_of_experience) : '',
          current_job_title: p.current_job_title || '',
          education_level: p.education_level || '',
          field_of_study: p.field_of_study || '',
          education_institution: p.education_institution || '',
          graduation_year: p.graduation_year ? String(p.graduation_year) : '',
          skills: (p.skills || []).map((s) => ({ name: s.name, proficiency: typeof s.proficiency === 'number' ? s.proficiency : 3 })),
          interests: p.interests || [],
          work_mode: p.work_mode || [],
          employment_type: p.employment_type || [],
          target_seniority: p.target_seniority || '',
          location: p.location || '',
          availability: p.availability || '',
          target_role: p.pinned_role || null,
          career_goal: p.career_goal || '',
          resume_text: p.resume_text || '',
          projects: p.projects || [],
          certifications: p.certifications || [],
          languages: p.languages || [],
          links: {
            linkedin: p.links?.linkedin || '',
            github: p.links?.github || '',
            portfolio: p.links?.portfolio || ''
          },
          summary: p.summary || '',
          experience: p.experience || [],
          email: p.email || '',
          phone: p.phone || '',
          achievements: p.achievements || [],
          leadership: p.leadership || [],
          training: p.training || [],
          publications: p.publications || [],
          volunteer: p.volunteer || [],
          coursework: p.coursework || [],
          competitions: p.competitions || [],
        })
      })
      .catch(() => {
        /* new user — start fresh */
      })
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const progress = ((step + 1) / STEPS.length) * 100
  const isStudentOrFresher = form.career_stage === 'student' || form.career_stage === 'fresher'

  function update<K extends keyof WizardState>(key: K, value: WizardState[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  function updateLink(key: keyof WizardState['links'], value: string) {
    setForm((f) => ({ ...f, links: { ...f.links, [key]: value } }))
  }

  function handleParsed(result: ResumeUploadResult) {
    setExtracted(result)
    setApplied(false)
    setError(null)
  }

  function applyExtracted() {
    if (!extracted) return
    const { resume_text, structure } = extracted

    const existingSkills = new Set(form.skills.map((s) => s.name.toLowerCase()))
    const newSkills = structure.skills
      .filter((name) => !existingSkills.has(name.toLowerCase()))
      .map((name) => ({ name, proficiency: 3 }))

    const existingProjects = new Set(form.projects.map((p) => p.name.toLowerCase()))
    const newProjects = structure.projects.filter((p) => !existingProjects.has(p.name.toLowerCase()))

    const existingCerts = new Set(form.certifications.map((c) => c.toLowerCase()))
    const newCerts = structure.certifications.filter((c) => !existingCerts.has(c.toLowerCase()))

    const existingLangs = new Set(form.languages.map((l) => l.toLowerCase()))
    const newLangs = structure.languages.filter((l) => !existingLangs.has(l.toLowerCase()))

    const links = { ...form.links }
    if (!links.linkedin && structure.links.linkedin) links.linkedin = structure.links.linkedin
    if (!links.github && structure.links.github) links.github = structure.links.github
    if (!links.portfolio && structure.links.portfolio) links.portfolio = structure.links.portfolio

    const ef = structure.education_fields ?? {}

    const mergeArr = (existing: string[], incoming: string[]) => {
      const s = new Set(existing.map((x) => x.toLowerCase()))
      return [...existing, ...incoming.filter((x) => !s.has(x.toLowerCase()))]
    }

    setForm((f) => ({
      ...f,
      name: f.name || structure.name || '',
      email: f.email || structure.email || '',
      phone: f.phone || structure.phone || '',
      location: f.location || structure.location || '',
      summary: f.summary || structure.summary || '',
      resume_text,
      skills: [...f.skills, ...newSkills],
      projects: [...f.projects, ...newProjects],
      certifications: mergeArr(f.certifications, newCerts),
      languages: mergeArr(f.languages, newLangs),
      links,
      education_level: f.education_level || ef.education_level || '',
      field_of_study: f.field_of_study || ef.field_of_study || '',
      education_institution: f.education_institution || ef.education_institution || '',
      graduation_year: f.graduation_year || ef.graduation_year || '',
      experience: f.experience.length > 0 ? f.experience : (structure.experience || []),
      achievements: mergeArr(f.achievements, structure.achievements || []),
      leadership: mergeArr(f.leadership, structure.leadership || []),
      training: mergeArr(f.training, structure.training || []),
      publications: mergeArr(f.publications, structure.publications || []),
      volunteer: mergeArr(f.volunteer, structure.volunteer || []),
      coursework: mergeArr(f.coursework, structure.coursework || []),
      competitions: mergeArr(f.competitions, structure.competitions || []),
      interests: f.interests.length > 0 ? f.interests : (structure.interests || []),
    }))
    setApplied(true)
  }

  function validateStep(): string | null {
    switch (STEPS[step].id) {
      case 'about':
        if (!form.name.trim()) return 'Please tell us your name.'
        if (!form.career_stage) return 'Select your career stage so we can calibrate the analysis.'
        return null
      case 'education':
        if (!form.education_level) return 'Select your highest education level.'
        return null
      case 'skills':
        if (form.skills.length === 0) return 'Add at least one skill — it powers your matches.'
        return null
      case 'interests':
        if (form.interests.length === 0) return 'Pick at least one interest area.'
        return null
      case 'goals':
        if (!form.career_goal.trim()) return 'Share your career goal so we can chart the path.'
        return null
      default:
        return null
    }
  }

  function next() {
    const v = validateStep()
    if (v) {
      setError(v)
      return
    }
    setError(null)
    setStep((s) => Math.min(s + 1, STEPS.length - 1))
  }

  function back() {
    setError(null)
    setStep((s) => Math.max(s - 1, 0))
  }

  function toPayload(): ProfileInput {
    return {
      name: form.name.trim(),
      career_stage: form.career_stage || null,
      years_of_experience: isStudentOrFresher ? 0 : form.years_of_experience ? Number(form.years_of_experience) : null,
      current_job_title: isStudentOrFresher ? null : form.current_job_title.trim() || null,
      education_level: form.education_level || null,
      field_of_study: form.field_of_study.trim() || null,
      education_institution: form.education_institution.trim() || null,
      graduation_year: form.graduation_year ? Number(form.graduation_year) : null,
      skills: form.skills,
      interests: form.interests,
      work_mode: form.work_mode,
      employment_type: form.employment_type,
      target_seniority: form.target_seniority || null,
      availability: form.availability || null,
      pinned_role: form.target_role,
      career_goal: form.career_goal.trim() || null,
      resume_text: form.resume_text.trim() || null,
      projects: form.projects
        .filter((p) => p.name.trim())
        .map((p) => ({
          name: p.name.trim(),
          description: p.description?.trim() || null,
          link: p.link?.trim() || null
        })),
      certifications: form.certifications,
      languages: form.languages,
      links: Object.fromEntries(
        Object.entries(form.links).filter(([, v]) => v && v.trim().length > 0)
      ),
      location: form.location.trim() || null,
      summary: form.summary.trim() || null,
      experience: form.experience,
      email: form.email.trim() || null,
      phone: form.phone.trim() || null,
      achievements: form.achievements,
      leadership: form.leadership,
      training: form.training,
      publications: form.publications,
      volunteer: form.volunteer,
      coursework: form.coursework,
      competitions: form.competitions,
    }
  }

  async function submit() {
    setSubmitting(true)
    setError(null)
    try {
      const payload = toPayload()
      const res = existing
        ? await apiPut<ProfileOutput>('/profiles/me', payload)
        : await apiPost<ProfileOutput>('/profiles/', payload)
      setResult(res)
      await refreshProfile()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  /* ---------------- SUCCESS SCREEN ---------------- */
  if (result) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-2xl items-center justify-center px-4 py-16">
        <motion.div
          initial={reduce ? undefined : { opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          className="glass-deep relative w-full overflow-hidden rounded-[32px] p-8 text-center shadow-lift sm:p-12"
        >
          <div aria-hidden className="absolute -top-20 left-1/2 h-48 w-96 -translate-x-1/2 rounded-full bg-primary-500/25 blur-[90px]" />
          <motion.div
            initial={{ scale: 0, rotate: -20 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.2 }}
            className="relative mx-auto flex h-20 w-20 items-center justify-center rounded-3xl border border-mint/30 bg-mint/12 shadow-[0_0_0_1px_rgba(52,211,153,0.2)]"
          >
            <PartyPopper className="h-9 w-9 text-mint" />
          </motion.div>
          <h2 className="relative mt-7 font-display text-3xl font-bold text-ink-fg">
            {existing ? 'Profile updated!' : `Welcome aboard, ${form.name.split(' ')[0]}!`}
          </h2>
          <p className="relative mx-auto mt-3 max-w-md text-[15px] leading-relaxed text-ink-muted">
            Your profile is live and powering every Margito feature — career matches, roadmaps, ATS resume analysis, job matching and mock interviews.
          </p>
          <div className="relative mx-auto mt-6 grid max-w-md grid-cols-3 gap-3">
            <SuccessStat label="Skills" value={result.normalized_skills?.length ?? 0} />
            <SuccessStat label="Categories" value={result.categories?.length ?? 0} />
            <SuccessStat label="Roles scanned" value="50+" />
          </div>
          <div className="relative mt-8 flex flex-wrap items-center justify-center gap-3">
            <a
              href="/recommendations"
              className="group inline-flex h-12 items-center gap-2 rounded-xl bg-gradient-to-b from-primary-400 to-primary-600 px-6 text-sm font-semibold text-white shadow-[0_8px_28px_-8px_rgba(99,102,241,0.6)] transition-all hover:-translate-y-0.5"
            >
              See my career matches
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </a>
            <a
              href="/dashboard"
              className="glass inline-flex h-12 items-center gap-2 rounded-xl px-6 text-sm font-semibold text-ink-fg transition-all hover:border-primary-400/40"
            >
              Go to dashboard
            </a>
          </div>
        </motion.div>
      </div>
    )
  }

  /* ---------------- WIZARD ---------------- */
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:py-14">
      {/* Stepper */}
      <div className="mb-10">
        <div className="flex items-center justify-between gap-1 overflow-x-auto pb-1 sm:gap-2">
          {STEPS.map((s, i) => (
            <div key={s.id} className="flex flex-1 items-center gap-1 sm:gap-2">
              <button
                onClick={() => i < step && setStep(i)}
                disabled={i > step}
                aria-label={`Step ${i + 1}: ${s.label}`}
                className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-[13px] transition-all duration-300 sm:h-9 sm:w-9',
                  i < step
                    ? 'border-mint/40 bg-mint/15 text-mint'
                    : i === step
                      ? 'border-primary-400/50 bg-primary-500/15 text-primary-600 dark:text-primary-300 shadow-glow'
                      : 'border-border bg-surface-raised text-ink-faint'
                )}
              >
                {i < step ? <Check className="h-4 w-4" /> : <s.icon className="h-4 w-4" />}
              </button>
              {i < STEPS.length - 1 && (
                <div className="h-px flex-1 overflow-hidden rounded bg-border">
                  <div
                    className={cn('h-full bg-gradient-to-r from-primary-400 to-mint transition-all duration-500', i < step ? 'w-full' : 'w-0')}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between">
          <p className="text-[13px] font-medium text-ink-muted">
            Step {step + 1} of {STEPS.length} — {STEPS[step].label}
          </p>
          <span className="font-display text-[13px] font-bold text-primary-700 dark:text-primary-300">{Math.round(progress)}%</span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-border">
          <div
            className="h-full rounded-full bg-gradient-to-r from-primary-400 to-mint transition-all duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={STEPS[step].id}
          initial={reduce ? undefined : { opacity: 0, x: 32 }}
          animate={{ opacity: 1, x: 0 }}
          exit={reduce ? undefined : { opacity: 0, x: -32 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="glass-deep relative overflow-hidden rounded-3xl p-6 shadow-lift sm:p-9">
            <div aria-hidden className="absolute -right-16 -top-16 h-48 w-48 rounded-full bg-primary-500/12 blur-[70px]" />

            {STEPS[step].id === 'resume' && (
              <div className="relative">
                <StepTitle
                  icon={UploadCloud}
                  title="Start with your resume"
                  desc="Upload your resume and we'll extract everything — skills, projects, education, experience, certifications and more. You can also paste the text below."
                />
                <div className="mt-6 space-y-5">
                  <ResumeUploader onParsed={handleParsed} />
                  {extracted && (
                    <>
                      <ScoreBreakdown analysis={extracted.analysis} />
                      <ResumeExtractPreview
                        structure={extracted.structure}
                        applied={applied}
                        onApply={applyExtracted}
                        existingSkills={form.skills.length}
                        existingProjects={form.projects.length}
                      />
                    </>
                  )}
                  <div className="flex items-center gap-3 py-1">
                    <div className="h-px flex-1 bg-border" />
                    <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                      or paste your resume text
                    </span>
                    <div className="h-px flex-1 bg-border" />
                  </div>
                  <Textarea
                    label="Resume text"
                    id="resume"
                    rows={5}
                    value={form.resume_text}
                    onChange={(e) => update('resume_text', e.target.value)}
                    placeholder="Paste your resume text — or upload above."
                    hint={
                      <span className="inline-flex items-center gap-1.5">
                        <UploadCloud className="h-3.5 w-3.5" /> Uploading is easiest — but pasting works too.
                      </span>
                    }
                  />
                </div>
              </div>
            )}

            {STEPS[step].id === 'about' && (
              <div className="relative">
                <StepTitle
                  icon={User}
                  title="Let's get acquainted"
                  desc="Where you are in your journey tells us how to calibrate every recommendation."
                />
                <div className="mt-6 space-y-5">
                  <Input label="Full name" id="name" value={form.name} onChange={(e) => update('name', e.target.value)} placeholder="e.g. Aarav Sharma" />
                  <div>
                    <p className="mb-2 text-[13px] font-medium text-ink-muted">Career stage</p>
                    <ChoiceCards
                      name="Career stage"
                      options={CAREER_STAGES}
                      value={form.career_stage}
                      onChange={(v) => update('career_stage', v)}
                    />
                  </div>
                  {isStudentOrFresher ? (
                    <p className="flex items-center gap-2 rounded-xl border border-mint/20 bg-mint/8 px-4 py-3 text-[13px] text-mint">
                      <Check className="h-4 w-4 shrink-0" /> We&apos;ll treat your experience as 0 years and focus on growth skills.
                    </p>
                  ) : (
                    <div className="grid gap-5 sm:grid-cols-2">
                      <Input
                        label="Years of experience"
                        id="years"
                        type="number"
                        min={0}
                        max={60}
                        step={0.5}
                        value={form.years_of_experience}
                        onChange={(e) => update('years_of_experience', e.target.value)}
                        placeholder="e.g. 3"
                      />
                      <Input
                        label="Current or last job title"
                        id="job-title"
                        value={form.current_job_title}
                        onChange={(e) => update('current_job_title', e.target.value)}
                        placeholder="e.g. Software Engineer"
                      />
                    </div>
                  )}
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Input
                      label="Email"
                      id="email"
                      type="email"
                      value={form.email}
                      onChange={(e) => update('email', e.target.value)}
                      placeholder="e.g. you@example.com"
                    />
                    <Input
                      label="Phone"
                      id="phone"
                      type="tel"
                      value={form.phone}
                      onChange={(e) => update('phone', e.target.value)}
                      placeholder="e.g. +1 555 123 4567"
                    />
                  </div>
                  <Input
                    label="Location (city or country)"
                    id="location"
                    value={form.location}
                    onChange={(e) => update('location', e.target.value)}
                    placeholder="e.g. Mumbai, India · New York, US"
                  />
                </div>
              </div>
            )}

            {STEPS[step].id === 'education' && (
              <div className="relative">
                <StepTitle
                  icon={GraduationCap}
                  title="Education background"
                  desc="Your education shapes which paths are realistic and how we rank roles."
                />
                <div className="mt-6 space-y-5">
                  <div>
                    <p className="mb-2 text-[13px] font-medium text-ink-muted">Highest education level</p>
                    <ChoiceCards
                      name="Education level"
                      columns={1}
                      options={EDUCATION_LEVELS.map((e) => ({ value: e, label: e }))}
                      value={form.education_level}
                      onChange={(v) => update('education_level', v)}
                    />
                  </div>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Input
                      label="Field of study"
                      id="field"
                      value={form.field_of_study}
                      onChange={(e) => update('field_of_study', e.target.value)}
                      placeholder="e.g. Computer Science"
                    />
                    <Input
                      label="Institution"
                      id="institution"
                      value={form.education_institution}
                      onChange={(e) => update('education_institution', e.target.value)}
                      placeholder="e.g. IIT Delhi"
                    />
                  </div>
                  <Input
                    label="Graduation year (optional)"
                    id="grad-year"
                    type="number"
                    min={1950}
                    max={2100}
                    value={form.graduation_year}
                    onChange={(e) => update('graduation_year', e.target.value)}
                    placeholder="e.g. 2025"
                  />
                </div>
              </div>
            )}

            {STEPS[step].id === 'skills' && (
              <div className="relative">
                <StepTitle
                  icon={Wrench}
                  title="What are you working with?"
                  desc="Search the taxonomy or type your own. Rate each skill — it tunes your matches, roadmap and interview questions."
                />
                <div className="relative mt-6">
                  <SkillInput skills={form.skills} onChange={(skills) => update('skills', skills)} />
                </div>
              </div>
            )}

            {STEPS[step].id === 'interests' && (
              <div className="relative">
                <StepTitle
                  icon={Sparkles}
                  title="Interests & work style"
                  desc="What excites you — and how do you like to work? This drives your matches and the jobs we surface."
                />
                <div className="mt-6 space-y-6">
                  <div>
                    <p className="mb-2 text-[13px] font-medium text-ink-muted">Interest areas (pick any)</p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {INTERESTS.map((interest) => {
                        const active = form.interests.includes(interest.key)
                        return (
                          <button
                            key={interest.key}
                            onClick={() =>
                              update(
                                'interests',
                                active
                                  ? form.interests.filter((i) => i !== interest.key)
                                  : [...form.interests, interest.key]
                              )
                            }
                            aria-pressed={active}
                            className={cn(
                              'flex items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm font-medium transition-all duration-200',
                              active
                                ? 'border-primary-400/50 bg-primary-500/12 text-primary-600 dark:text-primary-300 shadow-glow'
                                : 'border-border bg-surface-raised text-ink-muted hover:border-border hover:text-ink-fg'
                            )}
                          >
                            <interest.icon className={cn('h-5 w-5', interest.color)} />
                            <span className="flex-1">{interest.key}</span>
                            {active && <Check className="h-4 w-4 text-mint" />}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                  <div className="grid gap-6 sm:grid-cols-2">
                    <div>
                      <p className="mb-2 text-[13px] font-medium text-ink-muted">Work mode</p>
                      <MultiSelect name="Work mode" options={WORK_MODES} values={form.work_mode} onChange={(v) => update('work_mode', v)} />
                    </div>
                    <div>
                      <p className="mb-2 text-[13px] font-medium text-ink-muted">Employment type</p>
                      <MultiSelect name="Employment type" options={EMPLOYMENT_TYPES} values={form.employment_type} onChange={(v) => update('employment_type', v)} />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {STEPS[step].id === 'goals' && (
              <div className="relative">
                <StepTitle
                  icon={Target}
                  title="Where are you headed?"
                  desc="Pick a target role and tell us your ambition — we'll chart the road map and tailor your interview prep."
                />
                <div className="mt-6 space-y-6">
                  <div className="relative">
                    <p className="mb-2 text-[13px] font-medium text-ink-muted">Target role (optional)</p>
                    <RolePicker value={form.target_role} onChange={(v) => update('target_role', v)} />
                  </div>
                  <div>
                    <p className="mb-2 text-[13px] font-medium text-ink-muted">Level you&apos;re aiming for</p>
                    <ChoiceCards
                      name="Target seniority"
                      options={SENIORITIES.map((s) => ({ value: s, label: s }))}
                      value={form.target_seniority}
                      onChange={(v) => update('target_seniority', v)}
                    />
                  </div>
                  <div>
                    <p className="mb-2 text-[13px] font-medium text-ink-muted">When can you start?</p>
                    <ChoiceCards
                      name="Availability"
                      options={AVAILABILITIES.map((a) => ({ value: a, label: a }))}
                      value={form.availability}
                      onChange={(v) => update('availability', v)}
                    />
                  </div>
                  <Textarea
                    label="Career goal"
                    id="goal"
                    rows={3}
                    value={form.career_goal}
                    onChange={(e) => update('career_goal', e.target.value)}
                    placeholder="e.g. I want to become a senior machine learning engineer within two years…"
                    hint="Be specific about the role and timeline — it feeds the LLM analysis."
                  />
                </div>
              </div>
            )}

            {STEPS[step].id === 'story' && (
              <div className="relative">
                <StepTitle
                  icon={Briefcase}
                  title="Experience & projects"
                  desc="Review your extracted experience and projects — add or remove as needed."
                />
                <div className="mt-6 space-y-6">
                  {form.experience.length > 0 && (
                    <div>
                      <p className="mb-2 text-[13px] font-medium text-ink-muted">Experience highlights</p>
                      <div className="space-y-2">
                        {form.experience.map((exp, i) => (
                          <div key={i} className="flex items-start gap-2 rounded-xl border border-border bg-surface-raised p-3">
                            <p className="flex-1 text-[13.5px] leading-relaxed text-ink-fg">{exp}</p>
                            <button
                              onClick={() => update('experience', form.experience.filter((_, j) => j !== i))}
                              aria-label="Remove experience"
                              className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border text-ink-muted transition-colors hover:border-rose-soft/40 hover:text-rose-soft"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <p className="text-[13px] font-medium text-ink-muted">Projects</p>
                      <button
                        onClick={() => update('projects', [...form.projects, { name: '', description: '', link: '' }])}
                        className="inline-flex items-center gap-1 rounded-lg border border-primary-400/30 bg-primary-500/10 px-3 py-1.5 text-xs font-semibold text-primary-600 dark:text-primary-300 transition-colors hover:bg-primary-500/20"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add project
                      </button>
                    </div>
                    <div className="space-y-3">
                      {form.projects.map((project, i) => (
                        <div key={i} className="space-y-3 rounded-xl border border-border bg-surface-raised p-4">
                          <div className="flex items-center gap-2">
                            <Input
                              label="Project name"
                              id={`project-name-${i}`}
                              value={project.name}
                              onChange={(e) =>
                                update('projects', form.projects.map((p, j) => (j === i ? { ...p, name: e.target.value } : p)))
                              }
                              placeholder="e.g. AI Chatbot for Support"
                              className="[&>input]:h-10"
                            />
                            <button
                              onClick={() => update('projects', form.projects.filter((_, j) => j !== i))}
                              aria-label="Remove project"
                              className="mt-6 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border text-ink-muted transition-colors hover:border-rose-soft/40 hover:text-rose-soft"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                          <Textarea
                            label="What did you build & your role?"
                            id={`project-desc-${i}`}
                            rows={2}
                            value={project.description || ''}
                            onChange={(e) =>
                              update('projects', form.projects.map((p, j) => (j === i ? { ...p, description: e.target.value } : p)))
                            }
                            placeholder="One-liner: problem, stack, impact."
                          />
                          <Input
                            label="Link (optional)"
                            id={`project-link-${i}`}
                            value={project.link || ''}
                            onChange={(e) =>
                              update('projects', form.projects.map((p, j) => (j === i ? { ...p, link: e.target.value } : p)))
                            }
                            placeholder="https://github.com/you/project"
                          />
                        </div>
                      ))}
                      {form.projects.length === 0 && (
                        <p className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-[13px] text-ink-faint">
                          No projects yet — add one or two to boost your profile.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {STEPS[step].id === 'extras' && (
              <div className="relative">
                <StepTitle
                  icon={Link2}
                  title="Professional extras"
                  desc="Certifications, languages, links and more — optional but they make you matchable across more roles."
                />
                <div className="mt-6 space-y-6">
                  {form.summary && (
                    <div>
                      <p className="mb-2 text-[13px] font-medium text-ink-muted">Professional summary</p>
                      <p className="rounded-xl border border-border bg-surface-raised px-4 py-3 text-[13.5px] leading-relaxed text-ink-fg">{form.summary}</p>
                    </div>
                  )}
                  <div>
                    <p className="mb-2 text-[13px] font-medium text-ink-muted">Certifications</p>
                    <TagInput
                      name="Certifications"
                      values={form.certifications}
                      onChange={(v) => update('certifications', v)}
                      placeholder="Type a certification and press Enter — e.g. AWS Solutions Architect"
                    />
                  </div>
                  <div>
                    <p className="mb-2 text-[13px] font-medium text-ink-muted">Languages spoken</p>
                    <TagInput
                      name="Languages"
                      values={form.languages}
                      onChange={(v) => update('languages', v)}
                      placeholder="Type a language and press Enter — e.g. English"
                    />
                  </div>
                  <div>
                    <p className="mb-2 text-[13px] font-medium text-ink-muted">Achievements</p>
                    <TagInput
                      name="Achievements"
                      values={form.achievements}
                      onChange={(v) => update('achievements', v)}
                      placeholder="e.g. Won 1st place at hackathon"
                    />
                  </div>
                  <div>
                    <p className="mb-2 text-[13px] font-medium text-ink-muted">Leadership</p>
                    <TagInput
                      name="Leadership"
                      values={form.leadership}
                      onChange={(v) => update('leadership', v)}
                      placeholder="e.g. Led a team of 5 engineers"
                    />
                  </div>
                  <div>
                    <p className="mb-2 text-[13px] font-medium text-ink-muted">Training & workshops</p>
                    <TagInput
                      name="Training"
                      values={form.training}
                      onChange={(v) => update('training', v)}
                      placeholder="e.g. AWS re:Invent 2024"
                    />
                  </div>
                  <div>
                    <p className="mb-2 text-[13px] font-medium text-ink-muted">Publications</p>
                    <TagInput
                      name="Publications"
                      values={form.publications}
                      onChange={(v) => update('publications', v)}
                      placeholder="e.g. Research paper in IEEE"
                    />
                  </div>
                  <div>
                    <p className="mb-2 text-[13px] font-medium text-ink-muted">Volunteer work</p>
                    <TagInput
                      name="Volunteer"
                      values={form.volunteer}
                      onChange={(v) => update('volunteer', v)}
                      placeholder="e.g. Teaching coding to underprivileged kids"
                    />
                  </div>
                  <div>
                    <p className="mb-2 text-[13px] font-medium text-ink-muted">Relevant coursework</p>
                    <TagInput
                      name="Coursework"
                      values={form.coursework}
                      onChange={(v) => update('coursework', v)}
                      placeholder="e.g. Machine Learning, Data Structures"
                    />
                  </div>
                  <div>
                    <p className="mb-2 text-[13px] font-medium text-ink-muted">Competitions</p>
                    <TagInput
                      name="Competitions"
                      values={form.competitions}
                      onChange={(v) => update('competitions', v)}
                      placeholder="e.g. ACM ICPC Regional Finalist"
                    />
                  </div>
                  <div className="space-y-4">
                    <p className="text-[13px] font-medium text-ink-muted">Links</p>
                    <LinkField
                      icon={ExternalLink}
                      label="LinkedIn"
                      value={form.links.linkedin}
                      onChange={(v) => updateLink('linkedin', v)}
                      placeholder="https://linkedin.com/in/you"
                    />
                    <LinkField
                      icon={Activity}
                      label="GitHub"
                      value={form.links.github}
                      onChange={(v) => updateLink('github', v)}
                      placeholder="https://github.com/you"
                    />
                    <LinkField
                      icon={Globe}
                      label="Portfolio / website"
                      value={form.links.portfolio}
                      onChange={(v) => updateLink('portfolio', v)}
                      placeholder="https://your-site.com"
                    />
                  </div>
                </div>
              </div>
            )}

            {STEPS[step].id === 'review' && (
              <div className="relative">
                <StepTitle
                  icon={CheckCircle2}
                  title="Review your profile"
                  desc="Everything look right? Submit and let the engine work its magic."
                />
                <div className="mt-6 space-y-4">
                  <ReviewGroup title="About you">
                    <ReviewRow label="Name" value={form.name} />
                    <ReviewRow
                      label="Career stage"
                      value={CAREER_STAGES.find((c) => c.value === form.career_stage)?.label || form.career_stage || '—'}
                    />
                    <ReviewRow label="Email" value={form.email || '—'} />
                    <ReviewRow label="Phone" value={form.phone || '—'} />
                    <ReviewRow label="Location" value={form.location || '—'} />
                    {!isStudentOrFresher && (
                      <>
                        <ReviewRow label="Years of experience" value={form.years_of_experience || '—'} />
                        <ReviewRow label="Current role" value={form.current_job_title || '—'} />
                      </>
                    )}
                  </ReviewGroup>
                  <ReviewGroup title="Education">
                    <ReviewRow label="Level" value={form.education_level || '—'} />
                    <ReviewRow label="Field of study" value={form.field_of_study || '—'} />
                    <ReviewRow label="Institution" value={form.education_institution || '—'} />
                    <ReviewRow label="Graduation year" value={form.graduation_year || '—'} />
                  </ReviewGroup>
                  <ReviewGroup title={`Skills (${form.skills.length})`}>
                    <ReviewRow
                      label="Skills"
                      value={form.skills.map((s) => `${s.name} (${s.proficiency}/5)`).join(', ') || '—'}
                    />
                  </ReviewGroup>
                  <ReviewGroup title="Interests & work style">
                    <ReviewRow label="Interests" value={form.interests.join(', ') || '—'} />
                    <ReviewRow label="Work mode" value={form.work_mode.join(', ') || '—'} />
                    <ReviewRow label="Employment" value={form.employment_type.join(', ') || '—'} />
                    <ReviewRow label="Location" value={form.location || '—'} />
                  </ReviewGroup>
                  <ReviewGroup title="Goals">
                    <ReviewRow label="Target role" value={form.target_role || '—'} />
                    <ReviewRow label="Target level" value={form.target_seniority || '—'} />
                    <ReviewRow label="Availability" value={form.availability || '—'} />
                    <ReviewRow label="Career goal" value={form.career_goal || '—'} />
                  </ReviewGroup>
                  <ReviewGroup title="Experience highlights">
                    <ReviewRow
                      label="Resume"
                      value={form.resume_text ? `${form.resume_text.trim().length.toLocaleString()} characters pasted` : '—'}
                    />
                    <ReviewRow label="Experience" value={form.experience.length > 0 ? `${form.experience.length} entries` : '—'} />
                    <ReviewRow label="Projects" value={form.projects.filter((p) => p.name.trim()).map((p) => p.name).join(', ') || '—'} />
                    <ReviewRow label="Certifications" value={form.certifications.join(', ') || '—'} />
                    <ReviewRow label="Languages" value={form.languages.join(', ') || '—'} />
                    <ReviewRow label="Achievements" value={form.achievements.join(', ') || '—'} />
                    <ReviewRow label="Leadership" value={form.leadership.join(', ') || '—'} />
                    <ReviewRow label="Training" value={form.training.join(', ') || '—'} />
                    <ReviewRow label="Publications" value={form.publications.join(', ') || '—'} />
                    <ReviewRow label="Volunteer" value={form.volunteer.join(', ') || '—'} />
                    <ReviewRow label="Coursework" value={form.coursework.join(', ') || '—'} />
                    <ReviewRow label="Competitions" value={form.competitions.join(', ') || '—'} />
                    <ReviewRow
                      label="Links"
                      value={Object.entries(form.links).filter(([, v]) => v).map(([k]) => k[0].toUpperCase() + k.slice(1)).join(', ') || '—'}
                    />
                  </ReviewGroup>
                </div>
              </div>
            )}
          </div>
        </motion.div>
      </AnimatePresence>

      {error && (
        <motion.p
          initial={reduce ? undefined : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-4 rounded-xl border border-rose-soft/25 bg-rose-soft/8 px-4 py-3 text-sm text-rose-soft"
        >
          {error}
        </motion.p>
      )}

      <div className="mt-8 flex items-center justify-between gap-3">
        <button
          onClick={back}
          disabled={step === 0}
          className="inline-flex h-12 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-ink-muted transition-colors hover:text-ink-fg disabled:pointer-events-none disabled:opacity-40"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        {step < STEPS.length - 1 ? (
          <button
            onClick={next}
            className="group inline-flex h-12 items-center gap-2 rounded-xl bg-gradient-to-b from-primary-400 to-primary-600 px-7 text-sm font-semibold text-white shadow-[0_8px_28px_-8px_rgba(99,102,241,0.6)] transition-all hover:-translate-y-0.5"
          >
            Continue
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </button>
        ) : (
          <button
            onClick={submit}
            disabled={submitting}
            className="group inline-flex h-12 items-center gap-2 rounded-xl bg-gradient-to-b from-mint to-emerald-500 px-7 text-sm font-semibold text-ink-950 shadow-[0_8px_28px_-8px_rgba(52,211,153,0.6)] transition-all hover:-translate-y-0.5 disabled:opacity-60"
          >
            {submitting ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-ink-950/30 border-t-ink-950" />
                Analyzing…
              </>
            ) : (
              <>
                <Rocket className="h-4 w-4" />
                {existing ? 'Update my profile' : 'Create my profile'}
              </>
            )}
          </button>
        )}
      </div>
    </div>
  )
}

function StepTitle({ icon: Icon, title, desc }: { icon: typeof User; title: string; desc: string }) {
  return (
    <div className="flex items-start gap-4">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-primary-400/25 bg-primary-500/12">
        <Icon className="h-6 w-6 text-primary-700 dark:text-primary-300" />
      </span>
      <div>
        <h1 className="font-display text-2xl font-bold text-ink-fg">{title}</h1>
        <p className="mt-1 text-sm leading-relaxed text-ink-muted">{desc}</p>
      </div>
    </div>
  )
}

function ReviewGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-surface-raised p-4">
      <p className="mb-3 text-xs font-semibold uppercase tracking-[0.1em] text-ink-faint">{title}</p>
      <div className="space-y-2.5">{children}</div>
    </div>
  )
}

function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <p className="w-36 shrink-0 text-[13px] text-ink-faint">{label}</p>
      <p className="flex-1 text-right text-[13.5px] text-ink-fg">{value}</p>
    </div>
  )
}

function SuccessStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-border bg-surface-raised px-2 py-3">
      <p className="font-display text-xl font-bold text-primary-600 dark:text-primary-300">{value}</p>
      <p className="mt-0.5 text-[11px] text-ink-faint">{label}</p>
    </div>
  )
}

function LinkField({
  icon: Icon,
  label,
  value,
  onChange,
  placeholder
}: {
  icon: typeof ExternalLink
  label: string
  value: string
  onChange: (value: string) => void
  placeholder: string
}) {
  return (
    <div className="relative">
      <Icon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className="h-12 w-full rounded-xl border border-border bg-surface-raised pl-10 pr-4 text-[14px] text-ink-fg placeholder:text-ink-faint/70 outline-none transition-all duration-300 hover:border-border focus:border-primary-400/60 focus:ring-4 focus:ring-primary-400/10"
      />
    </div>
  )
}
