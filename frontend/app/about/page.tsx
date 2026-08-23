import type { Metadata } from 'next'
import Link from 'next/link'
import {
  ArrowRight,
  BrainCircuit,
  Compass,
  FileSearch,
  HeartHandshake,
  Map,
  Mic,
  ShieldCheck,
  Sparkles,
  Target,
  Users
} from 'lucide-react'
import SectionHeading from '../../components/ui/section-heading'
import { GlassCard } from '../../components/ui/glass-card'
import Reveal from '../../components/motion/Reveal'

export const metadata: Metadata = {
  title: 'About Us',
  description:
    'Margito is on a mission to take every student and job seeker from "I don\'t know what fits me" to "I got the offer" — one connected AI-powered journey.'
}

const VALUES = [
  {
    icon: Users,
    title: 'Built for real people',
    desc: 'Students, early-career job seekers and placement cells — not just CV templates and generic advice.'
  },
  {
    icon: BrainCircuit,
    title: 'AI with substance',
    desc: 'Real embeddings, real LLM reasoning and honest scoring — not chatbots hiding behind buzzwords.'
  },
  {
    icon: ShieldCheck,
    title: 'Free, forever',
    desc: 'The whole pipeline runs on free tiers, so career guidance never becomes a paywall.'
  },
  {
    icon: HeartHandshake,
    title: 'Honest feedback',
    desc: 'Every score and suggestion is explained, so you understand why — and what to do next.'
  }
]

const JOURNEY = [
  {
    icon: Compass,
    step: '01',
    title: 'Map your profile',
    desc: 'Turn raw background, skills and ambitions into a structured, normalized profile.'
  },
  {
    icon: Target,
    step: '02',
    title: 'Get AI direction',
    desc: 'Ranked career recommendations with honest fit analysis and a pinable target role.'
  },
  {
    icon: Map,
    step: '03',
    title: 'Grow with a plan',
    desc: 'A sequenced roadmap with curated, low-cost resources and persisted progress.'
  },
  {
    icon: FileSearch,
    step: '04',
    title: 'Polish your resume',
    desc: 'ATS-style scoring across five dimensions with concrete, actionable fixes.'
  },
  {
    icon: Sparkles,
    step: '05',
    title: 'Match your jobs',
    desc: 'Semantic matching against real postings — not keyword luck.'
  },
  {
    icon: Mic,
    step: '06',
    title: 'Win the interview',
    desc: 'Live AI mock interviews with a structured performance report.'
  }
]

export default function AboutPage() {
  return (
    <div className="relative">
      <section className="relative mx-auto max-w-7xl px-4 pb-16 pt-16 sm:px-6 md:pt-24">
        <Reveal className="relative z-10 mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-primary-400/30 bg-primary-500/10 px-4 py-1.5 text-[13px] font-medium text-primary-600 dark:text-primary-300">
            <Sparkles className="h-3.5 w-3.5 text-cyan-glow" />
            Who we are
          </span>
          <h1 className="mt-6 font-display text-4xl font-bold leading-[1.08] tracking-tight text-ink-fg sm:text-5xl md:text-[64px]">
            Your copilot from <span className="text-gradient">first step</span> to final offer.
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-ink-muted">
            Margito is a single connected system for career clarity, skill growth, resume
            optimization, job matching and interview readiness — where five disconnected tools used
            to live, we built one calm, focused journey.
          </p>
        </Reveal>
      </section>

      <section className="relative mx-auto max-w-7xl px-4 pb-20 sm:px-6">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {VALUES.map((v, i) => (
            <GlassCard key={v.title} hover glow="indigo" delay={i * 0.05} className="h-full">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-primary-400/25 bg-primary-500/12">
                <v.icon className="h-5 w-5 text-primary-300" />
              </span>
              <h3 className="mt-5 font-display text-lg font-bold text-ink-fg">{v.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-muted">{v.desc}</p>
            </GlassCard>
          ))}
        </div>
      </section>

      <section className="relative mx-auto max-w-7xl px-4 pb-20 sm:px-6">
        <div className="glass-deep relative overflow-hidden rounded-[28px] p-8 shadow-lift sm:p-12">
          <div aria-hidden className="absolute -left-20 -top-24 h-56 w-56 rounded-full bg-primary-500/18 blur-[80px]" />
          <div aria-hidden className="absolute -bottom-24 -right-16 h-56 w-56 rounded-full bg-cyan-glow/10 blur-[80px]" />
          <div className="relative">
            <SectionHeading
              eyebrow="The journey"
              title="One pipeline, end to end"
              description="Everything works together. Pin a role, follow the roadmap, sharpen your resume, match real jobs, and practice until you're offer-ready."
              align="center"
            />
            <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {JOURNEY.map((j) => (
                <GlassCard key={j.step} hover glow="cyan" delay={0} className="h-full">
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-glow/25 bg-cyan-glow/10">
                      <j.icon className="h-5 w-5 text-cyan-glow" />
                    </span>
                    <span className="font-display text-sm font-bold text-ink-faint">{j.step}</span>
                  </div>
                  <h3 className="mt-4 font-display text-lg font-bold text-ink-fg">{j.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{j.desc}</p>
                </GlassCard>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="relative mx-auto max-w-7xl px-4 pb-24 sm:px-6">
        <Reveal className="relative mx-auto max-w-2xl text-center">
          <h2 className="font-display text-3xl font-bold text-ink-fg md:text-4xl">
            Ready to see what fits you?
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
            Join free and get your first career recommendations in minutes.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
            <Link
              href="/signup"
              className="group inline-flex h-13 items-center gap-2 rounded-2xl bg-gradient-to-b from-primary-400 to-primary-600 px-7 text-[15px] font-semibold text-white shadow-[0_10px_36px_-8px_rgba(99,102,241,0.6)] transition-all duration-300 hover:-translate-y-0.5"
            >
              Create free account
              <ArrowRight className="h-4.5 w-4.5 transition-transform duration-300 group-hover:translate-x-1" />
            </Link>
            <Link
              href="/jobs"
              className="glass inline-flex h-13 items-center gap-2 rounded-2xl px-7 text-[15px] font-semibold text-ink-fg transition-all duration-300 hover:-translate-y-0.5 hover:border-primary-400/40 hover:shadow-glow"
            >
              Browse jobs
            </Link>
          </div>
        </Reveal>
      </section>
    </div>
  )
}
