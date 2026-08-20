import type { JobMatch } from './types'

const CACHE_PREFIX = 'margito_jobs_'
const CACHE_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours

interface JobCache {
  jobs: JobMatch[]
  fetchedAt: number
  profileHash: string
}

function profileHash(profile: Record<string, unknown>): string {
  const key = JSON.stringify({
    skills: profile.normalized_skills || profile.skills || [],
    location: profile.location || '',
    work_mode: profile.work_mode || [],
    employment_type: profile.employment_type || [],
    target_seniority: profile.target_seniority || '',
    career_stage: profile.career_stage || '',
    interests: profile.interests || [],
  })
  let hash = 0
  for (let i = 0; i < key.length; i++) {
    const char = key.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash |= 0
  }
  return String(hash)
}

export function loadCachedJobs(profile: Record<string, unknown>): JobMatch[] | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + 'data')
    if (!raw) return null
    const cache: JobCache = JSON.parse(raw)
    const isExpired = Date.now() - cache.fetchedAt > CACHE_TTL_MS
    const profileChanged = cache.profileHash !== profileHash(profile)
    if (isExpired || profileChanged) return null
    return cache.jobs
  } catch {
    return null
  }
}

export function saveCachedJobs(jobs: JobMatch[], profile: Record<string, unknown>): void {
  try {
    const cache: JobCache = {
      jobs,
      fetchedAt: Date.now(),
      profileHash: profileHash(profile),
    }
    localStorage.setItem(CACHE_PREFIX + 'data', JSON.stringify(cache))
  } catch {
    /* quota exceeded or private browsing */
  }
}

export function clearJobCache(): void {
  try {
    localStorage.removeItem(CACHE_PREFIX + 'data')
  } catch {
    /* ignore */
  }
}
