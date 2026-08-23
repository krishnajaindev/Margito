'use client'

import Link from 'next/link'
import Image from 'next/image'
import { motion, useInView, useReducedMotion, useScroll, useTransform } from 'framer-motion'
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
import Reveal from '../components/motion/Reveal'
import AnimatedNumber from '../components/motion/AnimatedNumber'
import ScoreRing from '../components/ui/score-ring'
import Progress from '../components/ui/progress'
import { useTheme } from '../lib/theme'
import { useMounted } from '../lib/use-mounted'
import FloatingParticles from '../components/motion/FloatingParticles'
import MagneticCard from '../components/motion/MagneticCard'
import WordReveal from '../components/motion/WordReveal'
import ScrollProgress from '../components/motion/ScrollProgress'

const FEATURES = [
  {
    icon: Radar,
    title: 'Profile Intelligence',
    desc: 'Turn raw background and skills into a structured, normalized profile with detected strengths and gaps.',
    gradient: 'from-indigo-500 to-violet-500',
    iconBg: 'bg-indigo-100 dark:bg-indigo-500/15',
    iconColor: 'text-indigo-600 dark:text-indigo-300'
  },
  {
    icon: Target,
    title: 'Career Matching',
    desc: 'Ranked role recommendations with fit scores and honest "why this fits you" reasoning.',
    gradient: 'from-cyan-500 to-teal-500',
    iconBg: 'bg-cyan-100 dark:bg-cyan-500/15',
    iconColor: 'text-cyan-600 dark:text-cyan-300'
  },
  {
    icon: Map,
    title: 'Adaptive Roadmaps',
    desc: 'Sequenced learning paths from foundations to interview prep, with curated resources.',
    gradient: 'from-emerald-500 to-green-500',
    iconBg: 'bg-emerald-100 dark:bg-emerald-500/15',
    iconColor: 'text-emerald-600 dark:text-emerald-300'
  },
  {
    icon: FileSearch,
    title: 'Resume Intelligence',
    desc: 'ATS-style scoring with a five-pillar breakdown and concrete fixes that move the needle.',
    gradient: 'from-violet-500 to-purple-500',
    iconBg: 'bg-violet-100 dark:bg-violet-500/15',
    iconColor: 'text-violet-600 dark:text-violet-300'
  },
  {
    icon: Users,
    title: 'Semantic Job Matching',
    desc: 'Find roles that genuinely fit your profile using embeddings — not just keyword luck.',
    gradient: 'from-sky-500 to-blue-500',
    iconBg: 'bg-sky-100 dark:bg-sky-500/15',
    iconColor: 'text-sky-600 dark:text-sky-300'
  },
  {
    icon: Mic,
    title: 'AI Mock Interviews',
    desc: 'Real spoken practice with role-tailored questions, live feedback, and a structured report.',
    gradient: 'from-amber-500 to-orange-500',
    iconBg: 'bg-amber-100 dark:bg-amber-500/15',
    iconColor: 'text-amber-600 dark:text-amber-300'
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
    desc: "Follow your adaptive roadmap, sharpen your resume, and practice interviews until you're offer-ready."
  }
]

const STATS = [
  { value: 100, suffix: '+', label: 'Job postings analyzed' },
  { value: 6, suffix: '', label: 'Core career modules' },
  { value: 2, suffix: 'm', label: 'Avg. response latency' },
  { value: 0, suffix: '$', label: 'Free forever' }
]

function FeatureCard({ f, index }: { f: typeof FEATURES[0]; index: number }) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true, margin: '-40px' })
  const reduce = useReducedMotion()

  return (
    <motion.div
      ref={ref}
      initial={reduce ? undefined : { opacity: 0, y: 60, scale: 0.9, rotateX: 8 }}
      animate={inView ? { opacity: 1, y: 0, scale: 1, rotateX: 0 } : undefined}
      transition={{ duration: 0.8, delay: index * 0.1, ease: [0.16, 1, 0.3, 1] }}
    >
      <MagneticCard>
        <motion.div
          className="group relative h-full overflow-hidden rounded-2xl p-6 sm:p-7 glass transition-all duration-500 hover:shadow-glow"
          whileHover={reduce ? undefined : { y: -8, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] } }}
        >
          <div
            aria-hidden
            className={`absolute -right-12 -top-12 h-40 w-40 rounded-full bg-gradient-to-br ${f.gradient} to-transparent opacity-0 blur-3xl transition-all duration-700 group-hover:opacity-20 group-hover:scale-125 dark:group-hover:opacity-15`}
          />
          <motion.div
            className={`relative inline-flex h-12 w-12 items-center justify-center rounded-xl ${f.iconBg} ${f.iconColor}`}
            whileHover={reduce ? undefined : { scale: 1.15, rotate: 8 }}
            transition={{ duration: 0.3, ease: [0.34, 1.56, 0.64, 1] }}
          >
            <f.icon className="h-6 w-6" />
          </motion.div>
          <h3 className="relative mt-5 font-display text-lg font-bold text-ink-fg">{f.title}</h3>
          <p className="relative mt-2.5 text-sm leading-relaxed text-ink-muted">{f.desc}</p>

          {/* Bottom gradient accent line */}
          <motion.div
            className={`absolute bottom-0 left-0 right-0 h-[2px] bg-gradient-to-r ${f.gradient} opacity-0`}
            initial={{ scaleX: 0 }}
            whileHover={{ scaleX: 1, opacity: 0.6 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: 'left' }}
          />
        </motion.div>
      </MagneticCard>
    </motion.div>
  )
}

export default function Home() {
  const reduce = useReducedMotion()
  const { theme } = useTheme()
  const mounted = useMounted()
  const dark = mounted ? theme === 'dark' : true
  const heroRef = useRef(null)
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] })
  const heroY = useTransform(scrollYProgress, [0, 1], [0, 100])
  const heroOpacity = useTransform(scrollYProgress, [0, 0.65], [1, 0])
  const heroScale = useTransform(scrollYProgress, [0, 1], [1, 1.1])
  const heroBlur = useTransform(scrollYProgress, [0, 0.65], [0, 8])

  const stepRef = useRef(null)
  const stepInView = useInView(stepRef, { once: true, margin: '-60px' })

  const stagger = {
    hidden: {},
    show: { transition: { staggerChildren: 0.15, delayChildren: 0.3 } }
  }

  const fadeUp = {
    hidden: { opacity: 0, y: 40, filter: 'blur(12px)' },
    show: {
      opacity: 1,
      y: 0,
      filter: 'blur(0px)',
      transition: { duration: 1, ease: [0.16, 1, 0.3, 1] as const }
    }
  }

  return (
    <div className="relative">
      <ScrollProgress />

      {/* ═══ HERO ═══ */}
      <section ref={heroRef} className="hero-animated-border relative min-h-[96vh] flex items-center justify-center overflow-hidden">
        <div className="hero-glow-line" />
        <motion.div style={{ y: heroY, opacity: heroOpacity, scale: heroScale }} className="absolute inset-0 z-0">
          <video
            src="/hero.mp4"
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-black/55" />
          <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/20 to-black/80" />
          <div className="absolute inset-0 bg-gradient-to-r from-black/30 via-transparent to-black/30" />
          <div className="absolute inset-0 bg-gradient-to-br from-indigo-950/30 via-transparent to-cyan-950/20" />
        </motion.div>

        <FloatingParticles count={35} />

        {/* Ambient orbs */}
        <motion.div
          className="absolute top-[15%] left-[8%] h-72 w-72 rounded-full bg-indigo-500/12 blur-[100px]"
          animate={{
            x: [0, 40, -25, 0],
            y: [0, -25, 20, 0],
            scale: [1, 1.15, 0.9, 1]
          }}
          transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
          aria-hidden
        />
        <motion.div
          className="absolute bottom-[15%] right-[10%] h-56 w-56 rounded-full bg-cyan-500/10 blur-[80px]"
          animate={{
            x: [0, -30, 20, 0],
            y: [0, 25, -15, 0],
            scale: [1, 0.9, 1.12, 1]
          }}
          transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut', delay: 2 }}
          aria-hidden
        />
        <motion.div
          className="absolute top-[50%] left-[50%] h-40 w-40 -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-500/8 blur-[70px]"
          animate={{ scale: [1, 1.3, 1], opacity: [0.3, 0.6, 0.3] }}
          transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut', delay: 4 }}
          aria-hidden
        />

        <motion.div
          initial="hidden"
          animate="show"
          variants={stagger}
          className="relative z-10 mx-auto max-w-4xl px-4 text-center sm:px-6"
        >
          <motion.div variants={fadeUp}>
            <motion.span
              className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/8 px-5 py-2 text-[13px] font-medium text-white/90 backdrop-blur-xl"
              whileHover={{ scale: 1.06, backgroundColor: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.25)' }}
              transition={{ duration: 0.25 }}
            >
              <motion.span
                animate={{ rotate: [0, 15, -15, 0], scale: [1, 1.2, 1] }}
                transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
              >
                <Sparkles className="h-3.5 w-3.5 text-cyan-glow" />
              </motion.span>
              AI-powered career copilot
            </motion.span>
          </motion.div>

          <motion.h1
            variants={fadeUp}
            className="mt-10 font-display text-[42px] font-extrabold leading-[1.02] tracking-tight text-white sm:text-6xl md:text-[82px]"
          >
            From{' '}
            <span className="relative inline-block">
              <span className="text-gradient">first step</span>
              <motion.span
                className="absolute -bottom-2 left-0 right-0 h-[3px] rounded-full bg-gradient-to-r from-indigo-400 via-cyan-400 to-emerald-400"
                initial={{ scaleX: 0, opacity: 0 }}
                animate={{ scaleX: 1, opacity: 1 }}
                transition={{ duration: 1.2, delay: 1.2, ease: [0.16, 1, 0.3, 1] }}
                style={{ transformOrigin: 'left' }}
              />
            </span>
            <br />
            to final offer.
          </motion.h1>

          <motion.p
            variants={fadeUp}
            className="mx-auto mt-8 max-w-2xl text-lg leading-relaxed text-white/70"
          >
            Margito takes you from &quot;I don&apos;t know what fits me&quot; to &quot;I got the offer&quot; — with skill
            analysis, learning roadmaps, resume intelligence and live AI interviews in one seamless journey.
          </motion.p>

          <motion.div variants={fadeUp} className="mt-11 flex flex-wrap items-center justify-center gap-4">
            <motion.div whileHover={{ scale: 1.05, y: -3 }} whileTap={{ scale: 0.97 }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}>
              <Link
                href="/onboarding"
                className="group inline-flex h-14 items-center gap-2.5 rounded-2xl bg-gradient-to-r from-indigo-500 via-primary-500 to-violet-500 px-8 text-[15px] font-semibold text-white shadow-[0_12px_40px_-8px_rgba(99,102,241,0.65)] transition-shadow duration-300 hover:shadow-[0_20px_60px_-8px_rgba(99,102,241,0.85)]"
              >
                Start your journey
                <ArrowRight className="h-4.5 w-4.5 transition-transform duration-300 group-hover:translate-x-1.5" />
              </Link>
            </motion.div>
            <motion.div whileHover={{ scale: 1.05, y: -3, backgroundColor: 'rgba(255,255,255,0.12)' }} whileTap={{ scale: 0.97 }} transition={{ duration: 0.25 }}>
              <Link
                href="/recommendations"
                className="inline-flex h-14 items-center gap-2.5 rounded-2xl border border-white/15 bg-white/6 px-8 text-[15px] font-semibold text-white backdrop-blur-xl transition-all duration-300 hover:border-white/25"
              >
                Explore role matches
              </Link>
            </motion.div>
          </motion.div>

          <motion.p variants={fadeUp} className="mt-7 text-[13px] text-white/40">
            Free forever · No credit card · Built for students &amp; job seekers
          </motion.p>
        </motion.div>

        {/* Scroll indicator */}
        <motion.div
          className="absolute bottom-10 left-1/2 -translate-x-1/2 z-10"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 2, duration: 0.8 }}
        >
          <motion.div
            className="flex h-10 w-6 items-center justify-center rounded-full border-2 border-white/20"
            animate={{ y: [0, 6, 0] }}
            transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
          >
            <motion.div
              className="h-1.5 w-1.5 rounded-full bg-white/50"
              animate={{ y: [0, 10, 0], opacity: [1, 0.2, 1] }}
              transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
            />
          </motion.div>
        </motion.div>
      </section>

      {/* ═══ APP MOCKUP ═══ */}
      <section className="relative mx-auto max-w-7xl px-4 py-24 sm:px-6 md:py-32">
        <Reveal delay={0.15} className="relative z-10 mx-auto max-w-5xl">
          <motion.div
            className="absolute -inset-x-16 -top-12 h-52 bg-indigo-400/15 dark:bg-primary-500/20 blur-[100px] rounded-full"
            animate={{ scale: [1, 1.12, 1], opacity: [0.3, 0.6, 0.3] }}
            transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
            aria-hidden
          />
          <div className="glass-deep relative overflow-hidden rounded-3xl p-1.5 shadow-lift">
            <div className="flex items-center gap-2 px-4 py-3">
              <span className="h-3 w-3 rounded-full bg-rose-soft/70" />
              <span className="h-3 w-3 rounded-full bg-amber-soft/70" />
              <span className="h-3 w-3 rounded-full bg-mint/70" />
              <span className="ml-3 h-6 flex-1 rounded-md bg-black/5 dark:bg-white/5" />
            </div>
            <div className="grid grid-cols-1 gap-4 rounded-2xl bg-surface-raised/60 p-4 md:grid-cols-3">
              <div className="glass col-span-1 rounded-2xl p-5 md:col-span-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary-500 dark:text-primary-400">Today</p>
                    <h4 className="mt-1 font-display text-lg font-bold text-ink-fg">Your career pulse</h4>
                  </div>
                  <span className="rounded-full bg-emerald-100 dark:bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 ring-1 ring-inset ring-emerald-200 dark:ring-emerald-400/30">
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
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-500/10">
                    <Mic className="h-4.5 w-4.5 text-primary-500 dark:text-primary-400" />
                  </span>
                  <div>
                    <p className="text-[13px] font-semibold text-ink-fg">Mock interview ready</p>
                    <p className="text-xs text-ink-muted">Next: Behavioral · 20 min</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ═══ FEATURES ═══ */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-24">
        <div className="mx-auto max-w-2xl text-center">
          <motion.span
            className="mb-4 inline-flex items-center gap-2 rounded-full border border-primary-200 dark:border-primary-400/25 bg-primary-50 dark:bg-primary-500/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-primary-600 dark:text-primary-300"
            initial={{ opacity: 0, scale: 0.8 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-cyan-glow animate-pulse" />
            Everything in one system
          </motion.span>
          <WordReveal
            text="One journey. Six superpowers."
            className="font-display text-3xl font-bold text-ink-fg md:text-[44px] md:leading-tight"
            delay={0.1}
            tag="h2"
          />
          <motion.p
            className="mt-5 text-[15px] leading-relaxed text-ink-muted"
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6, delay: 0.5 }}
          >
            Five disconnected tools become one connected system that understands who you are and where you&apos;re going.
          </motion.p>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <FeatureCard key={f.title} f={f} index={i} />
          ))}
        </div>
      </section>

      {/* ═══ HOW IT WORKS ═══ */}
      <section className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-24" ref={stepRef}>
        <div className="mx-auto max-w-2xl text-center">
          <motion.span
            className="mb-4 inline-flex items-center gap-2 rounded-full border border-primary-200 dark:border-primary-400/25 bg-primary-50 dark:bg-primary-500/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-primary-600 dark:text-primary-300"
            initial={{ opacity: 0, scale: 0.8 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
          >
            How it works
          </motion.span>
          <WordReveal
            text="Clarity in three steps"
            className="font-display text-3xl font-bold text-ink-fg md:text-[44px] md:leading-tight"
            delay={0.1}
            tag="h2"
          />
        </div>

        <div className="relative mt-16 grid grid-cols-1 gap-10 md:grid-cols-3">
          <motion.div
            aria-hidden
            className="absolute left-[16.7%] right-[16.7%] top-8 hidden h-px md:block"
            initial={{ scaleX: 0 }}
            animate={stepInView ? { scaleX: 1 } : undefined}
            transition={{ duration: 1.5, delay: 0.5, ease: [0.16, 1, 0.3, 1] }}
            style={{
              transformOrigin: 'left',
              background: dark
                ? 'linear-gradient(to right, transparent, rgba(168,162,158,0.25), transparent)'
                : 'linear-gradient(to right, transparent, rgba(120,100,60,0.15), transparent)'
            }}
          />
          {STEPS.map((s, i) => (
            <motion.div
              key={s.step}
              className="relative text-center"
              initial={{ opacity: 0, y: 60 }}
              animate={stepInView ? { opacity: 1, y: 0 } : undefined}
              transition={{ duration: 0.8, delay: i * 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              <motion.div
                className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-2xl glass shadow-glow"
                whileHover={reduce ? undefined : { scale: 1.15, rotate: 8 }}
                transition={{ duration: 0.35, ease: [0.34, 1.56, 0.64, 1] }}
              >
                <motion.div
                  animate={{ scale: [1, 1.1, 1] }}
                  transition={{ duration: 2.5, repeat: Infinity, ease: 'easeInOut', delay: i * 0.5 }}
                >
                  <s.icon className="h-7 w-7 text-primary-500 dark:text-primary-300" />
                </motion.div>
                <motion.span
                  className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 font-display text-[11px] font-bold text-white shadow-lg"
                  initial={{ scale: 0, rotate: -180 }}
                  animate={stepInView ? { scale: 1, rotate: 0 } : undefined}
                  transition={{ duration: 0.6, delay: i * 0.2 + 0.5, ease: [0.34, 1.56, 0.64, 1] }}
                >
                  {s.step}
                </motion.span>
              </motion.div>
              <h3 className="mt-7 font-display text-xl font-bold text-ink-fg">{s.title}</h3>
              <p className="mx-auto mt-3 max-w-xs text-sm leading-relaxed text-ink-muted">{s.desc}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ═══ STATS ═══ */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <Reveal>
          <div className="glass relative overflow-hidden rounded-3xl px-6 py-14 sm:px-12">
            <motion.div
              aria-hidden
              className="absolute -left-20 -top-20 h-60 w-60 rounded-full bg-indigo-400/15 dark:bg-primary-400/20 blur-[80px]"
              animate={{ scale: [1, 1.25, 1], x: [0, 25, 0] }}
              transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
            />
            <motion.div
              aria-hidden
              className="absolute -bottom-24 -right-16 h-60 w-60 rounded-full bg-cyan-400/15 dark:bg-cyan-glow/15 blur-[80px]"
              animate={{ scale: [1, 1.2, 1], y: [0, -20, 0] }}
              transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut', delay: 2 }}
            />
            <div className="relative grid grid-cols-2 gap-8 md:grid-cols-4">
              {STATS.map((stat, i) => (
                <motion.div
                  key={stat.label}
                  className="text-center"
                  initial={{ opacity: 0, y: 30 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.6, delay: i * 0.1 }}
                >
                  <p className="font-display text-4xl font-bold text-ink-fg md:text-5xl">
                    <AnimatedNumber value={stat.value} suffix={stat.suffix} />
                  </p>
                  <p className="mt-2 text-[13px] text-ink-muted">{stat.label}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </Reveal>
      </section>

      {/* ═══ CTA ═══ */}
      <section className="mx-auto max-w-4xl px-4 py-20 sm:px-6 md:py-28">
        <Reveal>
          <div className="glass-deep relative overflow-hidden rounded-[32px] px-8 py-16 text-center shadow-lift">
            <motion.div
              aria-hidden
              className="absolute inset-0 bg-gradient-to-br from-indigo-500/10 via-transparent to-cyan-500/10"
              animate={{ opacity: [0.3, 0.7, 0.3] }}
              transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
            />
            <motion.div
              className="absolute top-8 left-12 h-32 w-32 rounded-full bg-indigo-400/10 blur-[60px]"
              animate={{ x: [0, 25, 0], y: [0, -12, 0], scale: [1, 1.2, 1] }}
              transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
              aria-hidden
            />
            <motion.div
              className="absolute bottom-8 right-12 h-24 w-24 rounded-full bg-cyan-400/10 blur-[50px]"
              animate={{ x: [0, -20, 0], y: [0, 12, 0], scale: [1, 0.9, 1.1, 1] }}
              transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut', delay: 1.5 }}
              aria-hidden
            />
            <div className="relative">
              <motion.span
                className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl glass shadow-glow"
                animate={{ rotate: [0, 10, -10, 0], scale: [1, 1.08, 1] }}
                transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
              >
                <BrainCircuit className="h-7 w-7 text-primary-500 dark:text-primary-300" />
              </motion.span>
              <h2 className="mt-7 font-display text-3xl font-bold text-ink-fg md:text-[44px] md:leading-tight">
                Ready to find your <span className="text-gradient">direction?</span>
              </h2>
              <p className="mx-auto mt-5 max-w-lg text-[15px] leading-relaxed text-ink-muted">
                Build your profile in under five minutes and let Margito chart your path to the career you deserve.
              </p>
              <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
                <motion.div whileHover={{ scale: 1.05, y: -3 }} whileTap={{ scale: 0.97 }} transition={{ duration: 0.25 }}>
                  <Link
                    href="/onboarding"
                    className="group inline-flex h-14 items-center gap-2.5 rounded-2xl bg-gradient-to-r from-indigo-500 via-primary-500 to-violet-500 px-8 text-[15px] font-semibold text-white shadow-[0_10px_36px_-8px_rgba(99,102,241,0.6)] transition-shadow duration-300 hover:shadow-[0_16px_52px_-8px_rgba(99,102,241,0.85)]"
                  >
                    Build your profile
                    <ArrowRight className="h-4.5 w-4.5 transition-transform duration-300 group-hover:translate-x-1.5" />
                  </Link>
                </motion.div>
                <motion.div whileHover={{ scale: 1.05, y: -3 }} whileTap={{ scale: 0.97 }} transition={{ duration: 0.25 }}>
                  <Link
                    href="/dashboard"
                    className="glass inline-flex h-14 items-center gap-2.5 rounded-2xl px-8 text-[15px] font-semibold text-ink-fg transition-all duration-300 hover:border-primary-300 dark:hover:border-primary-400/40 hover:shadow-glow"
                  >
                    View the dashboard
                  </Link>
                </motion.div>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  )
}
