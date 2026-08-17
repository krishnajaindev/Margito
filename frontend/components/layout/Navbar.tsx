'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import { Compass, LogIn, LogOut, Menu, UserPlus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cn } from '../../lib/utils'
import { useAuth } from '../../lib/auth'

const PUBLIC_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/about', label: 'About Us' },
  { href: '/jobs', label: 'Jobs' }
]

const AUTH_LINKS = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/recommendations', label: 'Matches' },
  { href: '/roadmap', label: 'Roadmap' },
  { href: '/resume', label: 'Resume' },
  { href: '/interview', label: 'Interview' },
  { href: '/jobs', label: 'Jobs' }
]

export default function Navbar() {
  const { isAuthenticated, loading, logout, onboarded, profileChecked } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  const [prevPath, setPrevPath] = useState(pathname)
  const reduce = useReducedMotion()

  if (prevPath !== pathname) {
    setPrevPath(pathname)
    setOpen(false)
  }

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Logged-in users who haven't finished onboarding (or whose onboarding status
  // is still being checked) see nothing but Log out, so no tab is reachable
  // until onboarding has been confirmed one way or the other.
  const showOnboardingLock = isAuthenticated && (!profileChecked || !onboarded)
  const links = isAuthenticated
    ? showOnboardingLock
      ? []
      : AUTH_LINKS
    : PUBLIC_LINKS

  const logo = (
    <>
      <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary-400 to-primary-600 shadow-glow transition-transform duration-300 group-hover:scale-105">
        <Compass className="h-5 w-5 text-white" />
      </span>
      <span className="font-display text-[17px] font-bold tracking-tight text-ink-fg">
        Margito
      </span>
    </>
  )

  async function handleLogout() {
    await logout()
    router.push('/')
  }

  return (
    <header
      className={cn(
        'sticky top-0 z-50 w-full transition-all duration-300',
        scrolled || open
          ? 'border-b border-white/8 bg-ink-950/70 backdrop-blur-xl'
          : 'border-b border-transparent bg-transparent'
      )}
    >
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        {showOnboardingLock ? (
          <span className="flex cursor-default select-none items-center gap-2.5" aria-label="Margito">
            {logo}
          </span>
        ) : (
          <Link href={isAuthenticated ? '/dashboard' : '/'} className="group flex items-center gap-2.5">
            {logo}
          </Link>
        )}

        <div className="hidden items-center gap-1 lg:flex">
          {links.map((link) => {
            const isActive = pathname === link.href
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  'relative whitespace-nowrap rounded-full px-3 py-2 text-[13.5px] font-medium transition-colors duration-200 lg:px-3.5',
                  isActive ? 'text-ink-fg' : 'text-ink-muted hover:text-ink-fg'
                )}
              >
                {isActive && (
                  <motion.span
                    layoutId="nav-pill"
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-full border border-primary-400/30 bg-primary-500/12"
                  />
                )}
                <span className="relative">{link.label}</span>
              </Link>
            )
          })}
        </div>

        <div className="flex items-center gap-2">
          {loading ? (
            <div className="hidden items-center gap-2 sm:flex">
              <span className="h-9 w-20 animate-pulse rounded-full bg-white/8" />
              <span className="h-9 w-24 animate-pulse rounded-full bg-white/8" />
            </div>
          ) : isAuthenticated ? (
            <button
              onClick={handleLogout}
              className="hidden items-center gap-1.5 rounded-full px-4 py-2 text-[13.5px] font-semibold text-ink-muted transition-all duration-200 hover:bg-white/5 hover:text-ink-fg sm:inline-flex"
            >
              <LogOut className="h-4 w-4" /> Log out
            </button>
          ) : (
            <>
              <Link
                href="/login"
                className="hidden items-center gap-1.5 rounded-full px-4 py-2 text-[13.5px] font-semibold text-ink-muted transition-all duration-200 hover:text-ink-fg sm:inline-flex"
              >
                <LogIn className="h-4 w-4" /> Log In
              </Link>
              <Link
                href="/signup"
                className="hidden items-center gap-1.5 rounded-full bg-gradient-to-b from-primary-400 to-primary-600 px-4 py-2 text-[13.5px] font-semibold text-white transition-all duration-200 hover:-translate-y-0.5 hover:shadow-glow sm:inline-flex"
              >
                <UserPlus className="h-4 w-4" /> Sign Up
              </Link>
            </>
          )}
          <button
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? 'Close menu' : 'Open menu'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-ink-fg lg:hidden"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </nav>

      {open && (
        <motion.div
          initial={reduce ? undefined : { opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="overflow-hidden border-t border-white/8 lg:hidden"
        >
          <div className="space-y-1 px-4 py-4">
            {links.map((link) => {
              const isActive = pathname === link.href
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={cn(
                    'flex items-center justify-between rounded-xl px-4 py-3 text-[15px] font-medium transition-colors',
                    isActive ? 'bg-primary-500/15 text-primary-200' : 'text-ink-muted hover:bg-white/5 hover:text-ink-fg'
                  )}
                >
                  {link.label}
                  {isActive && <span className="h-1.5 w-1.5 rounded-full bg-primary-300" />}
                </Link>
              )
            })}

            <div className="flex flex-col gap-2 border-t border-white/8 pt-4">
              {loading ? null : isAuthenticated ? (
                <button
                  onClick={handleLogout}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-white/5 px-4 py-3 text-[15px] font-semibold text-ink-fg transition-colors hover:bg-white/10"
                >
                  <LogOut className="h-4 w-4" /> Log out
                </button>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/12 px-4 py-3 text-[15px] font-semibold text-ink-fg transition-colors hover:border-primary-400/50 hover:text-primary-200"
                  >
                    <LogIn className="h-4 w-4" /> Log In
                  </Link>
                  <Link
                    href="/signup"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-primary-400 to-primary-600 px-4 py-3 text-[15px] font-semibold text-white shadow-[0_8px_28px_-8px_rgba(99,102,241,0.6)]"
                  >
                    <UserPlus className="h-4 w-4" /> Sign Up
                  </Link>
                </>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </header>
  )
}
