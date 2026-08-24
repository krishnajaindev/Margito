'use client'

import Link from 'next/link'
import Image from 'next/image'
import { Sparkles } from 'lucide-react'
import { useTheme } from '../../lib/theme'
import { useMounted } from '../../lib/use-mounted'
import { useAuth } from '../../lib/auth'

const footerLinks = [
  { href: '/onboarding', label: 'Onboarding', protected: true },
  { href: '/recommendations', label: 'Career Matches', protected: true },
  { href: '/roadmap', label: 'Learning Roadmap', protected: true },
  { href: '/resume', label: 'Resume Analyzer', protected: true },
  { href: '/jobs', label: 'Job Matches', protected: true }
]

export default function Footer() {
  const { theme } = useTheme()
  const mounted = useMounted()
  const { isAuthenticated } = useAuth()
  const dark = mounted ? theme === 'dark' : true

  return (
    <footer className={dark
      ? 'relative mt-24 border-t border-white/6 bg-[#0c0a09]/60 backdrop-blur-xl'
      : 'relative mt-24 border-t border-[rgba(120,100,60,0.08)] bg-[#faf8f5]/80 backdrop-blur-xl'
    }>
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="flex flex-col justify-between gap-10 md:flex-row md:items-start">
          <div className="max-w-sm">
            <div className="flex items-center gap-2.5">
              <Image
                src="/icon.png"
                alt="Margito"
                width={32}
                height={32}
                className="rounded-lg"
              />
              <span className="font-display text-[15px] font-bold text-ink-fg">
                Margito
              </span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-ink-muted">
              Your AI-powered mentor for career clarity, skill growth and interview readiness. From first step to final offer.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-x-16 gap-y-3">
            {footerLinks.map((link) => {
              const href = link.protected && !isAuthenticated ? '/login' : link.href
              return (
                <Link
                  key={link.href}
                  href={href}
                  className="text-sm text-ink-muted transition-colors hover:text-ink-fg"
                >
                  {link.label}
                </Link>
              )
            })}
          </div>
        </div>

        <div className={dark
          ? 'mt-10 flex flex-col items-center justify-between gap-3 border-t border-white/6 pt-6 sm:flex-row'
          : 'mt-10 flex flex-col items-center justify-between gap-3 border-t border-[rgba(120,100,60,0.08)] pt-6 sm:flex-row'
        }>
          <p className="text-xs text-ink-faint">
            &copy; {new Date().getFullYear()} Margito. Crafted for growth-focused journeys.
          </p>
          <p className="inline-flex items-center gap-1.5 text-xs text-ink-faint">
            <Sparkles className="h-3.5 w-3.5 text-primary-400 dark:text-primary-300" />
            Powered by AI, guided by purpose
          </p>
        </div>
      </div>
    </footer>
  )
}
