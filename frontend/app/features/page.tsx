'use client'

import Link from 'next/link'
import { motion, useInView, useReducedMotion } from 'framer-motion'
import { useRef } from 'react'
import {
  ArrowRight,
  BarChart3,
  BrainCircuit,
  Compass,
  FileSearch,
  Map,
  Mic,
  Radar,
  Sparkles,
  Target,
  Users
} from 'lucide-react'
import WordReveal from '../../components/motion/WordReveal'
import Reveal from '../../components/motion/Reveal'
import MagneticCard from '../../components/motion/MagneticCard'

const FEATURES = [
  {
    icon: Radar,
    title: 'Profile Intelligence',
    tagline: 'Know yourself before you sell yourself.',
    description:
      'Margito transforms your raw background — education, experience, skills, and goals — into a structured, normalized profile. It detects your strengths, highlights skill gaps, and gives you a clear picture of where you stand.',
    highlights: ['Automatic skill normalization across 260+ categories', 'Strength & gap detection from your background', 'Structured profile that improves every other feature'],
    gradient: 'from-indigo-500 to-violet-500',
    iconBg: 'bg-indigo-100 dark:bg-indigo-500/15',
    iconColor: 'text-indigo-600 dark:text-indigo-300'
  },
  {
    icon: Target,
    title: 'Career Matching',
    tagline: 'Roles that actually fit you.',
    description:
      'Get ranked career recommendations with transparent fit scores. Every match comes with honest reasoning — why this role fits your skills, what gaps exist, and how to bridge them.',
    highlights: ['AI-powered role ranking with fit percentages', 'Transparent "why this fits" reasoning', 'Adaptive weights that learn from your preferences'],
    gradient: 'from-cyan-500 to-teal-500',
    iconBg: 'bg-cyan-100 dark:bg-cyan-500/15',
    iconColor: 'text-cyan-600 dark:text-cyan-300'
  },
  {
    icon: Map,
    title: 'Adaptive Roadmaps',
    tagline: 'A learning path built for you, not everyone.',
    description:
      'Follow sequenced learning paths from foundations to interview prep. Each roadmap is tailored to your current skill level, target role, and available time — with curated resources at every step.',
    highlights: ['Personalized sequencing based on skill gaps', 'Curated resources at every milestone', 'Progress tracking that adapts as you grow'],
    gradient: 'from-emerald-500 to-green-500',
    iconBg: 'bg-emerald-100 dark:bg-emerald-500/15',
    iconColor: 'text-emerald-600 dark:text-emerald-300'
  },
  {
    icon: FileSearch,
    title: 'Resume Intelligence',
    tagline: 'ATS-ready resumes, not guesswork.',
    description:
      'Upload your resume and get an ATS-style score with a five-pillar breakdown. Margito identifies exactly what to fix — from formatting issues to keyword gaps — with concrete, actionable suggestions.',
    highlights: ['Five-pillar ATS scoring system', 'Line-by-line improvement suggestions', 'Before/after comparison with impact metrics'],
    gradient: 'from-violet-500 to-purple-500',
    iconBg: 'bg-violet-100 dark:bg-violet-500/15',
    iconColor: 'text-violet-600 dark:text-violet-300'
  },
  {
    icon: Users,
    title: 'Semantic Job Matching',
    tagline: 'Jobs that match your profile, not just keywords.',
    description:
      'Find roles that genuinely fit your profile using embedding-based semantic search — not just keyword matching. Margito understands the meaning behind your skills and finds roles where you\'d actually thrive.',
    highlights: ['Embedding-based semantic matching', 'Real jobs from LinkedIn, Indeed, Glassdoor', 'Skill overlap scoring with remote filters'],
    gradient: 'from-sky-500 to-blue-500',
    iconBg: 'bg-sky-100 dark:bg-sky-500/15',
    iconColor: 'text-sky-600 dark:text-sky-300'
  },
  {
    icon: Mic,
    title: 'AI Mock Interviews',
    tagline: 'Practice like it\'s real, because it is.',
    description:
      'Real spoken practice with role-tailored questions, live AI feedback, and a structured post-interview report. Barge-in support means you can interrupt and redirect just like a real conversation.',
    highlights: ['Voice-to-voice with real-time AI feedback', 'Role-specific question generation', 'Structured debrief with improvement tips'],
    gradient: 'from-amber-500 to-orange-500',
    iconBg: 'bg-amber-100 dark:bg-amber-500/15',
    iconColor: 'text-amber-600 dark:text-amber-300'
  }
]

function FeatureDetail({ feature, index }: { feature: typeof FEATURES[0]; index: number }) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: '-80px' })
  const reduce = useReducedMotion()
  const isReversed = index % 2 === 1

  return (
    <motion.div
      ref={ref}
      initial={reduce ? undefined : { opacity: 0, y: 60 }}
      animate={inView ? { opacity: 1, y: 0 } : undefined}
      transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
      className={`grid grid-cols-1 gap-8 md:grid-cols-2 md:gap-16 items-center ${isReversed ? 'md:[direction:rtl]' : ''}`}
    >
      {/* Content */}
      <div className={isReversed ? 'md:[direction:ltr]' : ''}>
        <motion.div
          className={`inline-flex h-14 w-14 items-center justify-center rounded-2xl ${feature.iconBg} ${feature.iconColor} mb-5`}
          whileHover={reduce ? undefined : { scale: 1.1, rotate: 5 }}
          transition={{ duration: 0.3, ease: [0.34, 1.56, 0.64, 1] }}
        >
          <feature.icon className="h-7 w-7" />
        </motion.div>
        <h3 className="font-display text-2xl font-bold text-ink-fg md:text-3xl">{feature.title}</h3>
        <p className="mt-2 text-sm font-medium text-primary-500 dark:text-primary-400">{feature.tagline}</p>
        <p className="mt-4 text-[15px] leading-relaxed text-ink-muted">{feature.description}</p>
        <ul className="mt-5 space-y-2.5">
          {feature.highlights.map((h, i) => (
            <motion.li
              key={i}
              className="flex items-start gap-2.5 text-sm text-ink-muted"
              initial={{ opacity: 0, x: -10 }}
              animate={inView ? { opacity: 1, x: 0 } : undefined}
              transition={{ duration: 0.4, delay: 0.3 + i * 0.1 }}
            >
              <span className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-gradient-to-r ${feature.gradient}`} />
              {h}
            </motion.li>
          ))}
        </ul>
      </div>

      {/* Visual */}
      <div className={isReversed ? 'md:[direction:ltr]' : ''}>
        <MagneticCard>
          <div className="glass relative overflow-hidden rounded-2xl p-8">
            <div
              aria-hidden
              className={`absolute -right-10 -top-10 h-40 w-40 rounded-full bg-gradient-to-br ${feature.gradient} to-transparent opacity-10 blur-3xl`}
            />
            <div className="relative space-y-4">
              <div className="flex items-center gap-3">
                <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${feature.iconBg}`}>
                  <feature.icon className={`h-5 w-5 ${feature.iconColor}`} />
                </div>
                <div className="h-3 w-32 rounded-full bg-ink-700/10 dark:bg-white/10" />
              </div>
              <div className="space-y-2.5">
                <div className="h-2.5 w-full rounded-full bg-ink-700/8 dark:bg-white/8" />
                <div className="h-2.5 w-4/5 rounded-full bg-ink-700/8 dark:bg-white/8" />
                <div className="h-2.5 w-3/5 rounded-full bg-ink-700/8 dark:bg-white/8" />
              </div>
              <div className="flex gap-3 pt-2">
                <div className={`h-8 w-24 rounded-lg bg-gradient-to-r ${feature.gradient} opacity-60`} />
                <div className="h-8 w-20 rounded-lg bg-ink-700/8 dark:bg-white/8" />
              </div>
            </div>
          </div>
        </MagneticCard>
      </div>
    </motion.div>
  )
}

export default function FeaturesPage() {
  return (
    <div className="relative mx-auto max-w-6xl px-4 py-20 sm:px-6 md:py-28">
      {/* Header */}
      <div className="mx-auto max-w-2xl text-center mb-20">
        <motion.span
          className="mb-4 inline-flex items-center gap-2 rounded-full border border-primary-200 dark:border-primary-400/25 bg-primary-50 dark:bg-primary-500/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-primary-600 dark:text-primary-300"
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5 }}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Platform Features
        </motion.span>
        <WordReveal
          text="Everything you need to land your next role."
          className="font-display text-3xl font-bold text-ink-fg md:text-[44px] md:leading-tight"
          delay={0.1}
          tag="h1"
        />
        <motion.p
          className="mt-5 text-[15px] leading-relaxed text-ink-muted"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.6 }}
        >
          Six interconnected modules that take you from "what should I do?" to "when do I start?"
        </motion.p>
      </div>

      {/* Feature details */}
      <div className="space-y-24 md:space-y-32">
        {FEATURES.map((f, i) => (
          <FeatureDetail key={f.title} feature={f} index={i} />
        ))}
      </div>

      {/* CTA */}
      <Reveal className="mt-24 md:mt-32">
        <div className="glass-deep relative overflow-hidden rounded-[32px] px-8 py-16 text-center shadow-lift">
          <div className="relative">
            <h2 className="font-display text-3xl font-bold text-ink-fg md:text-[40px]">
              Ready to get started?
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-[15px] leading-relaxed text-ink-muted">
              Build your profile in under five minutes and unlock all six features.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <motion.div whileHover={{ scale: 1.04, y: -2 }} whileTap={{ scale: 0.97 }}>
                <Link
                  href="/onboarding"
                  className="group inline-flex h-13 items-center gap-2.5 rounded-2xl bg-gradient-to-r from-indigo-500 via-primary-500 to-violet-500 px-8 text-[15px] font-semibold text-white shadow-[0_10px_36px_-8px_rgba(99,102,241,0.6)] transition-shadow duration-300 hover:shadow-[0_14px_44px_-8px_rgba(99,102,241,0.8)]"
                >
                  Start for free
                  <ArrowRight className="h-4.5 w-4.5 transition-transform duration-300 group-hover:translate-x-1" />
                </Link>
              </motion.div>
            </div>
          </div>
        </div>
      </Reveal>
    </div>
  )
}
