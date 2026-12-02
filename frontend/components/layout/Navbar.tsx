'use client'

import Link from 'next/link'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import { LogIn, LogOut, Menu, Moon, Sun, UserPlus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cn } from '../../lib/utils'
import { useAuth } from '../../lib/auth'
import { useTheme } from '../../lib/theme'
import { useMounted } from '../../lib/use-mounted'

const PUBLIC_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/features', label: 'Features' },
  { href: '/about', label: 'About Us' }
]

const AUTH_LINKS = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/recommendations', label: 'Matches' },
  { href: '/roadmap', label: 'Roadmap' },
  { href: '/resume', label: 'Resume' },
  { href: '/verify-skills', label: 'Verify Skills' },
  { href: '/interview', label: 'Interview' },
  { href: '/jobs', label: 'Jobs' }
]

export default function Navbar() {
  const { isAuthenticated, loading, logout, onboarded, profileChecked } = useAuth()
  const { theme, toggle } = useTheme()
  const router = useRouter()
  const pathname = usePathname()
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  const [prevPath, setPrevPath] = useState(pathname)
  const reduce = useReducedMotion()
  const mounted = useMounted()
  const dark = mounted ? theme === 'dark' : true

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

  const showOnboardingLock = isAuthenticated && (!profileChecked || !onboarded)
  const links = isAuthenticated
    ? showOnboardingLock ? [] : AUTH_LINKS
    : PUBLIC_LINKS

  const logo = (
    <div className="flex items-center gap-2.5">
      <Image
        src="/icon.png"
        alt="Margito"
        width={36}
        height={36}
        className="rounded-xl"
        priority
      />
      <span className="font-display text-[17px] font-bold tracking-tight text-ink-fg">
        Margito
      </span>
    </div>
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
          ? dark
            ? 'border-b border-white/6 bg-[#0c0a09]/70 backdrop-blur-xl'
            : 'border-b border-[rgba(120,100,60,0.08)] bg-[#faf8f5]/80 backdrop-blur-xl'
          : 'border-b border-transparent bg-transparent'
      )}
    >
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <div className="flex-shrink-0">
          {showOnboardingLock ? (
            <span className="flex cursor-default select-none items-center gap-2.5" aria-label="Margito">
              {logo}
            </span>
          ) : (
            <Link href={isAuthenticated ? '/dashboard' : '/'} className="group flex items-center gap-2.5">
              {logo}
            </Link>
          )}
        </div>

        <div className="hidden items-center gap-1 justify-center lg:flex">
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
                    className={cn(
                      'absolute inset-0 rounded-full',
                      dark
                        ? 'border border-white/10 bg-white/6'
                        : 'border border-indigo-200/60 bg-indigo-50/80'
                    )}
                  />
                )}
                <span className="relative">{link.label}</span>
              </Link>
            )
          })}
        </div>

        <div className="flex flex-shrink-0 items-center gap-2">
          <motion.button
            onClick={toggle}
            aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            className={cn(
              'inline-flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-200',
              dark
                ? 'border border-white/8 bg-white/5 text-ink-muted hover:text-ink-fg hover:bg-white/10'
                : 'border border-[rgba(120,100,60,0.1)] bg-white text-ink-muted hover:text-ink-fg hover:bg-[#f5f0eb] shadow-sm'
            )}
            whileHover={{ scale: 1.1, rotate: 15 }}
            whileTap={{ scale: 0.9 }}
            transition={{ duration: 0.2 }}
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </motion.button>

          {loading ? (
            <div className="hidden items-center gap-2 sm:flex">
              <span className={cn('h-9 w-20 animate-pulse rounded-full', dark ? 'bg-white/5' : 'bg-[rgba(120,100,60,0.06)]')} />
              <span className={cn('h-9 w-24 animate-pulse rounded-full', dark ? 'bg-white/5' : 'bg-[rgba(120,100,60,0.06)]')} />
            </div>
          ) : isAuthenticated ? (
            <motion.button
              onClick={handleLogout}
              className={cn(
                'hidden items-center gap-1.5 rounded-full px-4 py-2 text-[13.5px] font-semibold transition-all duration-200 sm:inline-flex',
                dark
                  ? 'text-ink-muted hover:bg-white/5 hover:text-ink-fg'
                  : 'text-ink-muted hover:bg-[rgba(120,100,60,0.05)] hover:text-ink-fg'
              )}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
            >
              <LogOut className="h-4 w-4" /> Log out
            </motion.button>
          ) : (
            <>
              <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
                <Link
                  href="/login"
                  className="hidden items-center gap-1.5 rounded-full px-4 py-2 text-[13.5px] font-semibold text-ink-muted transition-all duration-200 hover:text-ink-fg sm:inline-flex"
                >
                  <LogIn className="h-4 w-4" /> Log In
                </Link>
              </motion.div>
              <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }}>
                <Link
                  href="/signup"
                  className="hidden items-center gap-1.5 rounded-full bg-gradient-to-r from-indigo-500 via-primary-500 to-violet-500 px-4 py-2 text-[13.5px] font-semibold text-white shadow-[0_4px_16px_-4px_rgba(99,102,241,0.4)] transition-shadow duration-200 hover:shadow-[0_6px_20px_-4px_rgba(99,102,241,0.55)] sm:inline-flex"
                >
                  <UserPlus className="h-4 w-4" /> Sign Up
                </Link>
              </motion.div>
            </>
          )}
          <button
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? 'Close menu' : 'Open menu'}
            className={cn(
              'inline-flex h-10 w-10 items-center justify-center rounded-xl text-ink-fg lg:hidden transition-all duration-200',
              dark
                ? 'border border-white/8 bg-white/5'
                : 'border border-[rgba(120,100,60,0.1)] bg-white shadow-sm'
            )}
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
          className={cn('overflow-hidden border-t lg:hidden', dark ? 'border-white/6' : 'border-[rgba(120,100,60,0.08)]')}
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
                    isActive
                      ? 'bg-primary-500/10 text-primary-600 dark:text-primary-300'
                      : 'text-ink-muted hover:bg-primary-500/5 dark:hover:bg-white/5 hover:text-ink-fg'
                  )}
                >
                  {link.label}
                  {isActive && <span className="h-1.5 w-1.5 rounded-full bg-primary-500 dark:bg-primary-300" />}
                </Link>
              )
            })}

            <div className={cn('flex flex-col gap-2 pt-4', dark ? 'border-t border-white/6' : 'border-t border-[rgba(120,100,60,0.08)]')}>
              {loading ? null : isAuthenticated ? (
                <button
                  onClick={handleLogout}
                  className={cn(
                    'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-[15px] font-semibold text-ink-fg transition-colors',
                    dark ? 'bg-white/5 hover:bg-white/10' : 'bg-[rgba(120,100,60,0.04)] hover:bg-[rgba(120,100,60,0.08)]'
                  )}
                >
                  <LogOut className="h-4 w-4" /> Log out
                </button>
              ) : (
                <>
                  <Link
                    href="/login"
                    className={cn(
                      'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-[15px] font-semibold text-ink-fg transition-colors',
                      dark
                        ? 'border border-white/8 hover:border-primary-400/40 hover:text-primary-300'
                        : 'border border-[rgba(120,100,60,0.1)] hover:border-primary-300 hover:text-primary-600'
                    )}
                  >
                    <LogIn className="h-4 w-4" /> Log In
                  </Link>
                  <Link
                    href="/signup"
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 via-primary-500 to-violet-500 px-4 py-3 text-[15px] font-semibold text-white shadow-[0_8px_28px_-8px_rgba(99,102,241,0.6)]"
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
