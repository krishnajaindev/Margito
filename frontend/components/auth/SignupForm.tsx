'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, CheckCircle2, Circle, Rocket, ShieldAlert } from 'lucide-react'
import { useAuth } from '../../lib/auth'
import { errorMessage } from '../../lib/api-client'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { cn } from '../../lib/utils'

function validatePassword(pw: string) {
  return {
    length: pw.length >= 8,
    letter: /[a-zA-Z]/.test(pw),
    number: /\d/.test(pw)
  }
}

export default function SignupForm() {
  const reduce = useReducedMotion()
  const router = useRouter()
  const { register } = useAuth()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const checks = validatePassword(password)
  const allPass = checks.length && checks.letter && checks.number
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())
  const canSubmit = name.trim().length > 0 && emailOk && allPass

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setTouched(true)
    setError(null)
    if (!canSubmit) return
    setSubmitting(true)
    try {
      await register(name.trim(), email.trim(), password)
      router.push('/onboarding')
      router.refresh()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  const requirement = (label: string, ok: boolean) => (
    <span className={cn('inline-flex items-center gap-1.5 text-xs', ok ? 'text-mint' : 'text-ink-faint')}>
      {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
      {label}
    </span>
  )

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
            <Rocket className="h-6 w-6 text-primary-300" />
          </span>

          <h1 className="relative mt-6 text-center font-display text-3xl font-bold text-ink-fg">
            Create your account
          </h1>
          <p className="relative mt-2 text-center text-sm text-ink-muted">
            Free forever. No credit card. Your copilot from first step to final offer.
          </p>

          <form onSubmit={handleSubmit} noValidate className="relative mt-8 space-y-5">
            <Input
              label="Full name"
              id="name"
              autoComplete="name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Aarav Sharma"
            />
            <Input
              label="Email"
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              error={touched && email.trim().length > 0 && !emailOk ? 'Enter a valid email address.' : undefined}
            />
            <div>
              <Input
                label="Password"
                id="password"
                type="password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  setTouched(true)
                }}
                placeholder="At least 8 characters"
                error={touched && !allPass ? 'Make sure your password meets all the requirements below.' : undefined}
              />
              {password.length > 0 && (
                <div className="mt-2.5 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                  {requirement('8+ characters', checks.length)}
                  {requirement('A letter', checks.letter)}
                  {requirement('A number', checks.number)}
                </div>
              )}
            </div>

            {error && (
              <motion.p
                initial={reduce ? undefined : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-start gap-2.5 rounded-xl border border-rose-soft/25 bg-rose-soft/8 px-4 py-3 text-sm text-rose-soft"
              >
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </motion.p>
            )}

            <Button type="submit" size="lg" loading={submitting} className="w-full">
              {!submitting && <Rocket className="h-4 w-4" />}
              {submitting ? 'Creating your account…' : 'Sign Up'}
            </Button>
          </form>

          <p className="relative mt-7 text-center text-sm text-ink-muted">
            Already have an account?{' '}
            <Link
              href="/login"
              className="inline-flex items-center gap-1 font-semibold text-primary-600 dark:text-primary-300 transition-colors hover:text-primary-700 dark:hover:text-primary-200"
            >
              Log In <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </p>
        </div>
      </motion.div>
    </div>
  )
}
