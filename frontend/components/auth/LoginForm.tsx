'use client'

import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, Compass, LogIn } from 'lucide-react'
import { useAuth } from '../../lib/auth'
import { errorMessage } from '../../lib/api-client'
import { Button } from '../ui/button'
import { Input } from '../ui/input'

export default function LoginForm() {
  const reduce = useReducedMotion()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { login } = useAuth()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const next = searchParams.get('next')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const { onboarded } = await login(email, password)
      router.push(onboarded ? next || '/dashboard' : '/onboarding')
      router.refresh()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-[80vh] max-w-md items-center justify-center px-4 py-16">
      <motion.div
        initial={reduce ? undefined : { opacity: 0, scale: 0.96, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
        className="glass-deep relative w-full overflow-hidden rounded-[32px] p-8 shadow-lift sm:p-10"
      >
        <div aria-hidden className="absolute -top-20 left-1/2 h-48 w-96 -translate-x-1/2 rounded-full bg-primary-500/25 blur-[90px]" />

        <div className="relative">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-primary-400/30 bg-primary-500/15 shadow-glow">
            <Compass className="h-6 w-6 text-primary-300" />
          </span>

          <h1 className="relative mt-6 text-center font-display text-3xl font-bold text-ink-fg">
            Welcome back
          </h1>
          <p className="relative mt-2 text-center text-sm text-ink-muted">
            Log in to continue your career journey.
          </p>

          <form onSubmit={handleSubmit} className="relative mt-8 space-y-5">
            <Input
              label="Email"
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
            <Input
              label="Password"
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />

            {error && (
              <motion.p
                initial={reduce ? undefined : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-xl border border-rose-soft/25 bg-rose-soft/8 px-4 py-3 text-sm text-rose-soft"
              >
                {error}
              </motion.p>
            )}

            <Button type="submit" size="lg" loading={submitting} className="w-full">
              {!submitting && <LogIn className="h-4 w-4" />}
              {submitting ? 'Logging you in…' : 'Log In'}
            </Button>
          </form>

          <p className="relative mt-7 text-center text-sm text-ink-muted">
            New to Margito?{' '}
            <Link
              href="/signup"
              className="inline-flex items-center gap-1 font-semibold text-primary-600 dark:text-primary-300 transition-colors hover:text-primary-700 dark:hover:text-primary-200"
            >
              Create an account <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </p>
        </div>
      </motion.div>
    </div>
  )
}
