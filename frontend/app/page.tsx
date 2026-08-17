'use client'

import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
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
import { StaggerGroup, StaggerItem } from '../components/motion/Stagger'
import Reveal from '../components/motion/Reveal'
import AnimatedNumber from '../components/motion/AnimatedNumber'
import ScoreRing from '../components/ui/score-ring'
import Progress from '../components/ui/progress'

const FEATURES = [
  {
    icon: Radar,
    title: 'Profile Intelligence',
    desc: 'Turn raw background and skills into a structured, normalized profile with detected strengths and gaps.',
    color: 'text-primary-300',
    glow: 'from-primary-500/20'
  },
  {
    icon: Target,
    title: 'Career Matching',
    desc: 'Ranked role recommendations with fit scores and honest "why this fits you" reasoning.',
    color: 'text-cyan-glow',
    glow: 'from-cyan-glow/20'
  },
  {
    icon: Map,
    title: 'Adaptive Roadmaps',
    desc: 'Sequenced learning paths from foundations to interview prep, with curated resources.',
    color: 'text-mint',
    glow: 'from-mint/20'
  },
  {
    icon: FileSearch,
    title: 'Resume Intelligence',
    desc: 'ATS-style scoring with a five-pillar breakdown and concrete fixes that actually move the needle.',
    color: 'text-lavender',
    glow: 'from-lavender/20'
  },
  {
    icon: Users,
    title: 'Semantic Job Matching',
    desc: 'Find roles that genuinely fit your profile using embeddings — not just keyword luck.',
    color: 'text-sky-soft',
    glow: 'from-sky-soft/20'
  },
  {
    icon: Mic,
    title: 'AI Mock Interviews',
    desc: 'Real spoken practice with role-tailored questions, live feedback, and a structured report.',
    color: 'text-amber-soft',
    glow: 'from-amber-soft/20'
  }
]

const STEPS = [
  {
    icon: Compass,
    step: '01',
    title: 'Map your profile',
    desc: 'Answer a few quick questions about your background, skills and ambitions. Resume parsing does the heavy lifting.'
  },
  {
    icon: BrainCircuit,
    step: '02',
    title: 'Get AI direction',
    desc: 'Receive ranked career paths with honest fit analysis, then pin your target role as your north star.'
  },
  {
    icon: BarChart3,
    step: '03',
    title: 'Grow with a plan',
    desc: 'Follow your adaptive roadmap, sharpen your resume, and practice interviews until you\'re offer-ready.'
  }
]

const STATS = [
  { value: 100, suffix: '+', label: 'Job postings analyzed' },
  { value: 6, suffix: '', label: 'Core career modules' },
  { value: 2, suffix: 'm', label: 'Avg. interview latency' },
  { value: 0, suffix: '$', label: 'Free forever' }
]

export default function Home() {
  const reduce = useReducedMotion()

  const heroTitle = {
    hidden: { opacity: 0, y: 26 },
    show: { opacity: 1, y: 0, transition: { duration: 0.8, ease: [0.22, 1, 0.36, 1] as const } }
  }

  return (
    <div className="relative">
      {/* HERO */}
      <section className="relative mx-auto max-w-7xl overflow-hidden px-4 pb-20 pt-16 sm:px-6 md:pt-24 lg:pb-28">
        <motion.div
          initial="hidden"
          animate="show"
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.1 } } }}
          className="relative z-10 mx-auto max-w-3xl text-center"
        >
          <motion.div variants={heroTitle}>
            <span className="inline-flex items-center gap-2 rounded-full border border-primary-400/30 bg-primary-500/10 px-4 py-1.5 text-[13px] font-medium text-primary-200">
              <Sparkles className="h-3.5 w-3.5 text-cyan-glow" />
              Your AI-powered career copilot
            </span>
          </motion.div>

          <motion.h1
            variants={heroTitle}
            className="mt-6 font-display text-[44px] font-bold leading-[1.04] tracking-tight text-ink-fg sm:text-6xl md:text-[76px]"
          >
            From <span className="text-gradient">first step</span>
            <br />
            to final offer.
          </motion.h1>

          <motion.p
            variants={heroTitle}
            className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-ink-muted"
          >
            Margito takes you from &quot;I don&apos;t know what fits me&quot; to &quot;I got the offer&quot; — with skill analysis, learning roadmaps, resume intelligence and live AI interviews in one seamless journey.
          </motion.p>

          <motion.div variants={heroTitle} className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
            <Link
              href="/onboarding"
              className="group inline-flex h-13 items-center gap-2 rounded-2xl bg-gradient-to-b from-primary-400 to-primary-600 px-7 text-[15px] font-semibold text-white shadow-[0_10px_36px_-8px_rgba(99,102,241,0.6)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_14px_44px_-8px_rgba(99,102,241,0.75)]"
            >
              Start your journey
              <ArrowRight className="h-4.5 w-4.5 transition-transform duration-300 group-hover:translate-x-1" />
            </Link>
            <Link
              href="/recommendations"
              className="glass inline-flex h-13 items-center gap-2 rounded-2xl px-7 text-[15px] font-semibold text-ink-fg transition-all duration-300 hover:-translate-y-0.5 hover:border-primary-400/40 hover:shadow-glow"
            >
              Explore role matches
            </Link>
          </motion.div>

          <motion.p variants={heroTitle} className="mt-5 text-[13px] text-ink-faint">
            Free forever · No credit card · Built for students & job seekers
          </motion.p>
        </motion.div>

        {/* App mockup */}
        <motion.div
          initial={reduce ? undefined : { opacity: 0, y: 60, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 1, ease: [0.22, 1, 0.36, 1], delay: 0.45 }}
          className="relative z-10 mx-auto mt-16 max-w-5xl"
        >
          <div className="absolute -inset-x-8 -top-10 h-40 bg-primary-500/20 blur-[90px]" aria-hidden />
          <div className="glass-deep relative overflow-hidden rounded-3xl p-2 shadow-lift">
            <div className="flex items-center gap-2 px-4 py-3">
              <span className="h-3 w-3 rounded-full bg-rose-soft/70" />
              <span className="h-3 w-3 rounded-full bg-amber-soft/70" />
              <span className="h-3 w-3 rounded-full bg-mint/70" />
              <span className="ml-3 h-6 flex-1 rounded-md bg-white/5" />
            </div>
            <div className="grid grid-cols-1 gap-4 rounded-2xl bg-ink-950/50 p-4 md:grid-cols-3">
              <div className="glass col-span-1 rounded-2xl p-5 md:col-span-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary-300">Today</p>
                    <h4 className="mt-1 font-display text-lg font-bold text-ink-fg">Your career pulse</h4>
                  </div>
                  <span className="rounded-full bg-mint/12 px-3 py-1 text-xs font-semibold text-mint ring-1 ring-inset ring-mint/25">
                    On track
                  </span>
                </div>
                <div className="mt-5 space-y-4">
                  <Progress label="Roadmap progress" value={68} color="primary" showLabel />
                  <Progress label="Resume strength" value={82} color="cyan" showLabel />
                  <Progress label="Interview readiness" value={54} color="mint" showLabel />
                </div>
              </div>
              <div className="flex flex-col gap-4">
                <div className="glass flex flex-1 items-center justify-center gap-4 rounded-2xl p-5">
                  <ScoreRing value={87} size={86} strokeWidth={8} sublabel="Best match" color="mint" />
                  <div className="space-y-1.5">
                    <p className="font-display text-sm font-bold text-ink-fg">ML Engineer</p>
                    <p className="text-xs text-ink-muted">94% skill overlap</p>
                  </div>
                </div>
                <div className="glass flex flex-1 items-center gap-3 rounded-2xl p-5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-500/15">
                    <Mic className="h-4.5 w-4.5 text-primary-300" />
                  </span>
                  <div>
                    <p className="text-[13px] font-semibold text-ink-fg">Mock interview ready</p>
                    <p className="text-xs text-ink-muted">Next: Behavioral · 20 min</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </section>

      {/* FEATURES */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 md:py-28">
        <Reveal className="mx-auto max-w-2xl text-center">
          <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary-400/25 bg-primary-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-primary-300">
            <span className="h-1.5 w-1.5 rounded-full bg-cyan-glow" />
            Everything in one system
          </span>
          <h2 className="font-display text-3xl font-bold text-ink-fg md:text-5xl">
            One journey. <span className="text-gradient">Six superpowers.</span>
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-ink-muted">
            Five disconnected tools become one connected system that understands who you are and where you&apos;re going.
          </p>
        </Reveal>

        <StaggerGroup className="mt-14 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <StaggerItem key={f.title}>
              <div className="glass group relative h-full overflow-hidden rounded-2xl p-6 transition-all duration-300 hover:-translate-y-1.5 hover:border-primary-400/25 hover:shadow-glow">
                <div
                  aria-hidden
                  className={`absolute -right-10 -top-10 h-32 w-32 rounded-full bg-gradient-to-br ${f.glow} to-transparent opacity-0 blur-2xl transition-opacity duration-500 group-hover:opacity-100`}
                />
                <span className={`relative inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/5 ${f.color}`}>
                  <f.icon className="h-6 w-6" />
                </span>
                <h3 className="relative mt-5 font-display text-lg font-bold text-ink-fg">{f.title}</h3>
                <p className="relative mt-2 text-sm leading-relaxed text-ink-muted">{f.desc}</p>
              </div>
            </StaggerItem>
          ))}
        </StaggerGroup>
      </section>

      {/* HOW IT WORKS */}
      <section className="relative mx-auto max-w-7xl px-4 py-20 sm:px-6 md:py-28">
        <Reveal className="mx-auto max-w-2xl text-center">
          <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary-400/25 bg-primary-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-primary-300">
            How it works
          </span>
          <h2 className="font-display text-3xl font-bold text-ink-fg md:text-5xl">
            Clarity in <span className="text-gradient">three steps</span>
          </h2>
        </Reveal>

        <StaggerGroup className="relative mt-14 grid grid-cols-1 gap-8 md:grid-cols-3">
          <div
            aria-hidden
            className="absolute left-1/2 top-8 hidden h-px w-2/3 -translate-x-1/2 bg-gradient-to-r from-transparent via-white/15 to-transparent md:block"
          />
          {STEPS.map((s) => (
            <StaggerItem key={s.step} className="relative text-center">
              <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-primary-400/30 bg-ink-850 shadow-glow">
                <s.icon className="h-7 w-7 text-primary-300" />
                <span className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-primary-400 to-primary-600 font-display text-[11px] font-bold text-white">
                  {s.step}
                </span>
              </div>
              <h3 className="mt-6 font-display text-xl font-bold text-ink-fg">{s.title}</h3>
              <p className="mx-auto mt-2.5 max-w-xs text-sm leading-relaxed text-ink-muted">{s.desc}</p>
            </StaggerItem>
          ))}
        </StaggerGroup>
      </section>

      {/* STATS */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <Reveal>
          <div className="glass relative overflow-hidden rounded-3xl px-6 py-12 sm:px-12">
            <div
              aria-hidden
              className="absolute -left-20 -top-20 h-56 w-56 rounded-full bg-primary-500/20 blur-[80px]"
            />
            <div
              aria-hidden
              className="absolute -bottom-24 -right-16 h-56 w-56 rounded-full bg-cyan-glow/15 blur-[80px]"
            />
            <div className="relative grid grid-cols-2 gap-8 md:grid-cols-4">
              {STATS.map((stat) => (
                <div key={stat.label} className="text-center">
                  <p className="font-display text-4xl font-bold text-ink-fg md:text-5xl">
                    <AnimatedNumber value={stat.value} suffix={stat.suffix} />
                  </p>
                  <p className="mt-2 text-[13px] text-ink-muted">{stat.label}</p>
                </div>
              ))}
            </div>
          </div>
        </Reveal>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-4xl px-4 py-20 sm:px-6 md:py-28">
        <Reveal>
          <div className="glass-deep relative overflow-hidden rounded-[32px] px-8 py-16 text-center shadow-lift">
            <div
              aria-hidden
              className="absolute inset-0 bg-gradient-to-br from-primary-500/15 via-transparent to-cyan-glow/10"
            />
            <div className="relative">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-primary-400/30 bg-primary-500/15 shadow-glow">
                <BrainCircuit className="h-7 w-7 text-primary-300" />
              </span>
              <h2 className="mt-6 font-display text-3xl font-bold text-ink-fg md:text-5xl">
                Ready to find your <span className="text-gradient">direction?</span>
              </h2>
              <p className="mx-auto mt-4 max-w-lg text-[15px] leading-relaxed text-ink-muted">
                Build your profile in under five minutes and let Margito chart your path to the career you deserve.
              </p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
                <Link
                  href="/onboarding"
                  className="group inline-flex h-13 items-center gap-2 rounded-2xl bg-gradient-to-b from-primary-400 to-primary-600 px-8 text-[15px] font-semibold text-white shadow-[0_10px_36px_-8px_rgba(99,102,241,0.6)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_14px_44px_-8px_rgba(99,102,241,0.75)]"
                >
                  Build your profile
                  <ArrowRight className="h-4.5 w-4.5 transition-transform duration-300 group-hover:translate-x-1" />
                </Link>
                <Link
                  href="/dashboard"
                  className="glass inline-flex h-13 items-center gap-2 rounded-2xl px-8 text-[15px] font-semibold text-ink-fg transition-all duration-300 hover:-translate-y-0.5 hover:border-primary-400/40 hover:shadow-glow"
                >
                  View the dashboard
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  )
}
