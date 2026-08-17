import Link from 'next/link'
import { Compass, Sparkles } from 'lucide-react'

const footerLinks = [
  { href: '/onboarding', label: 'Onboarding' },
  { href: '/recommendations', label: 'Career Matches' },
  { href: '/roadmap', label: 'Learning Roadmap' },
  { href: '/resume', label: 'Resume Analyzer' },
  { href: '/jobs', label: 'Job Matches' }
]

export default function Footer() {
  return (
    <footer className="relative mt-24 border-t border-white/8 bg-ink-950/60 backdrop-blur-xl">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="flex flex-col justify-between gap-10 md:flex-row md:items-start">
          <div className="max-w-sm">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-primary-400 to-primary-600">
                <Compass className="h-4 w-4 text-white" />
              </span>
              <span className="font-display text-[15px] font-bold text-ink-fg">
                Margito
              </span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">
              Your AI-powered mentor for career clarity, skill growth and interview readiness. From first step to final offer.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-x-16 gap-y-3">
            {footerLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-sm text-ink-muted transition-colors hover:text-ink-fg"
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-white/8 pt-6 sm:flex-row">
          <p className="text-xs text-ink-faint">
            © {new Date().getFullYear()} Margito. Crafted for growth-focused journeys.
          </p>
          <p className="inline-flex items-center gap-1.5 text-xs text-ink-faint">
            <Sparkles className="h-3.5 w-3.5 text-primary-300" />
            Powered by AI, guided by purpose
          </p>
        </div>
      </div>
    </footer>
  )
}
