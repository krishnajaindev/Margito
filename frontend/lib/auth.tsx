'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import { Compass } from 'lucide-react'
import { ApiError, apiGet, apiPost } from './api-client'
import type { ProfileOutput } from './types'

export interface AuthUser {
  id: string
  email: string
  name: string
  created_at?: string | null
}

interface AuthContextValue {
  user: AuthUser | null
  isAuthenticated: boolean
  loading: boolean
  /** The raw JWT — needed for cross-origin WebSocket connections. */
  token: string | null
  /** True once the user has completed onboarding (a profile exists). */
  onboarded: boolean
  /** True once we've checked whether a profile exists. */
  profileChecked: boolean
  /** True when the profile check itself failed (ambiguous — keep the app gated). */
  profileError: boolean
  login: (email: string, password: string) => Promise<{ user: AuthUser; onboarded: boolean }>
  register: (name: string, email: string, password: string) => Promise<{ user: AuthUser; onboarded: boolean }>
  logout: () => Promise<void>
  /** Re-fetch profile existence. Returns the current onboarded state. */
  refreshProfile: () => Promise<boolean>
}

/** Pages that are locked until onboarding is complete. */
const LOCKED_PATHS = ['/', '/dashboard', '/recommendations', '/roadmap', '/resume', '/interview', '/jobs']
/** Pages logged-in users should be sent away from. */
const ENTRY_PATHS = ['/', '/login', '/signup']
/** Public marketing pages that render immediately — never behind the auth check. */
const IMMEDIATE_PAGES = ['/', '/about', '/login', '/signup']

/** Full-screen splash shown while auth/onboarding state is being resolved. */
function AuthGateScreen({ error, onRetry }: { error: boolean; onRetry: () => void }) {
  const reduce = useReducedMotion()
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <motion.span
          animate={reduce ? undefined : { scale: [1, 1.08, 1], opacity: [0.7, 1, 0.7] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
          className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary-400 to-primary-600 shadow-glow"
        >
          <Compass className="h-7 w-7 text-white" />
        </motion.span>
        {error ? (
          <>
            <p className="text-sm font-medium text-ink-muted">We couldn&apos;t verify your account.</p>
            <button
              onClick={onRetry}
              className="mt-1 rounded-full border border-primary-400/30 bg-primary-500/15 px-5 py-2 text-[13px] font-semibold text-primary-600 dark:text-primary-300 transition-colors hover:bg-primary-500/25"
            >
              Retry
            </button>
          </>
        ) : (
          <p className="text-sm font-medium text-ink-muted">Checking your account…</p>
        )}
      </div>
    </div>
  )
}

const TOKEN_KEY = 'margito_token'

function readStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [token, setToken] = useState<string | null>(readStoredToken)
  const [loading, setLoading] = useState(true)
  const [onboarded, setOnboarded] = useState(false)
  const [profileChecked, setProfileChecked] = useState(false)
  const [profileError, setProfileError] = useState(false)
  const router = useRouter()
  const pathname = usePathname()

  const refreshProfile = useCallback(async (): Promise<boolean> => {
    try {
      await apiGet<ProfileOutput>('/profiles/me')
      setOnboarded(true)
      setProfileChecked(true)
      setProfileError(false)
      return true
    } catch (err) {
      const status = err instanceof ApiError ? err.status : undefined
      if (status === 404) {
        // 404 is the definitive "never onboarded" signal.
        setOnboarded(false)
        setProfileChecked(true)
        setProfileError(false)
        return false
      }
      // Ambiguous (network error, 5xx, …): never guess. Keep the app gated so
      // tabs can't flash and pages can't fire profile requests we can't back up.
      setProfileError(true)
      return false
    }
  }, [])

  useEffect(() => {
    let mounted = true
    apiGet<AuthUser & { access_token?: string } | null>('/auth/me')
      .then(async (data) => {
        if (!mounted) return
        const u = data && 'id' in data ? data : null
        if (u) {
          const at = (data as { access_token?: string }).access_token
          if (at) {
            setToken(at)
            try { localStorage.setItem(TOKEN_KEY, at) } catch { /* no-op */ }
          }
          delete (data as unknown as Record<string, unknown>).access_token
        }
        setUser(u)
        if (u) {
          await refreshProfile()
        } else {
          // Stale or expired session — clean up cookie + localStorage so
          // proxy.ts presence-only guard doesn't let dead sessions into
          // protected pages.
          setToken(null)
          try { localStorage.removeItem(TOKEN_KEY) } catch { /* no-op */ }
          setProfileChecked(true)
          setOnboarded(false)
        }
      })
      .catch(() => {
        if (mounted) {
          setUser(null)
          setToken(null)
          try { localStorage.removeItem(TOKEN_KEY) } catch { /* no-op */ }
        }
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [refreshProfile])

  /* Onboarding gate: keep non-onboarded users off feature pages, and send
     onboarded users away from onboarding/login/signup. */
  useEffect(() => {
    if (loading || !profileChecked || !user) return
    const onLockedPage = LOCKED_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))
    if (!onboarded && onLockedPage) {
      router.replace('/onboarding')
    } else if (onboarded && ENTRY_PATHS.includes(pathname)) {
      router.replace('/dashboard')
    }
  }, [loading, profileChecked, user, onboarded, pathname, router])

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await apiPost<{ user: AuthUser; access_token: string }>('/auth/login', { email, password })
      setUser(data.user)
      setToken(data.access_token)
      try { localStorage.setItem(TOKEN_KEY, data.access_token) } catch { /* no-op */ }
      setProfileChecked(false)
      const done = await refreshProfile()
      return { user: data.user, onboarded: done }
    },
    [refreshProfile]
  )

  const register = useCallback(
    async (name: string, email: string, password: string) => {
      const data = await apiPost<{ user: AuthUser; access_token: string }>('/auth/register', { name, email, password })
      setUser(data.user)
      setToken(data.access_token)
      try { localStorage.setItem(TOKEN_KEY, data.access_token) } catch { /* no-op */ }
      setProfileChecked(false)
      const done = await refreshProfile()
      return { user: data.user, onboarded: done }
    },
    [refreshProfile]
  )

  const logout = useCallback(async () => {
    try {
      await apiPost('/auth/logout', {})
    } catch {
      /* cookie is cleared best-effort */
    }
    setUser(null)
    setToken(null)
    try { localStorage.removeItem(TOKEN_KEY) } catch { /* no-op */ }
    setOnboarded(false)
    setProfileChecked(false)
    setProfileError(false)
  }, [])

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: !!user,
      loading,
      token,
      onboarded,
      profileChecked,
      profileError,
      login,
      register,
      logout,
      refreshProfile
    }),
    [user, loading, token, onboarded, profileChecked, profileError, login, register, logout, refreshProfile]
  )

  /* Never mount a page (and never show tabs) until we KNOW whether the user has
     onboarded. On login/register this blocks the gap between `setUser` and the
     profile existence check, so a not-yet-onboarded account can't flash the full
     nav or fire profile-dependent requests that 404. Anonymous users are never
     gated (they have nothing to check). */
  const onLockedPage = LOCKED_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  const isImmediate = IMMEDIATE_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  const gate =
    !isImmediate &&
    (loading || (!!user && (!profileChecked || (!onboarded && onLockedPage))))

  return (
    <AuthContext.Provider value={value}>
      {gate ? <AuthGateScreen error={profileError} onRetry={() => void refreshProfile()} /> : children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider')
  return ctx
}
