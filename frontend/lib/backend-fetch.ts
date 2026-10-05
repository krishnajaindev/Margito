/**
 * Server-side fetch helper for talking to the Render backend.
 *
 * Why this exists: Render's free tier spins the service down after ~15 minutes
 * of inactivity, and a cold start takes 50-90 seconds to boot. A naive proxy
 * either times out or (worse) holds the request open long enough for Vercel's
 * edge rate limiter to answer 429 — which is indistinguishable from a broken
 * backend in the browser.
 *
 * Strategy:
 *  - first attempt gets a long timeout so it can simply wait out a cold start
 *  - transient statuses (429/5xx) and network errors are retried with
 *    exponential backoff + jitter
 *  - `Retry-After` is honoured when the upstream provides it
 */

const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504])

/** Long enough to cover an observed Render cold start (timed at ~90s). */
const COLD_START_TIMEOUT_MS = 100_000
/** Once the service is warm, responses are milliseconds; don't wait long. */
const WARM_TIMEOUT_MS = 30_000
const MAX_ATTEMPTS = 4
const MAX_BACKOFF_MS = 8_000

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function retryAfterMs(res: Response): number | null {
  const header = res.headers.get('retry-after')
  if (!header) return null
  const seconds = Number(header)
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(seconds * 1000, 60_000)
  }
  // HTTP-date form
  const date = Date.parse(header)
  if (Number.isFinite(date)) {
    return Math.min(Math.max(date - Date.now(), 0), 60_000)
  }
  return null
}

function backoffMs(attempt: number): number {
  const base = Math.min(1000 * 2 ** attempt, MAX_BACKOFF_MS)
  return base + Math.floor(Math.random() * 250)
}

export interface BackendFetchOptions {
  /** Total attempts including the first. Default 4. */
  attempts?: number
}

/**
 * Fetch the backend, retrying cold starts and transient failures.
 * Resolves with the final Response (including non-OK ones) or rejects only
 * when every attempt threw a network/timeout error.
 */
export async function fetchBackend(
  url: string,
  init: RequestInit = {},
  { attempts = MAX_ATTEMPTS }: BackendFetchOptions = {},
): Promise<Response> {
  let lastError: unknown

  for (let attempt = 0; attempt < attempts; attempt++) {
    const isFirst = attempt === 0
    const timeout = isFirst ? COLD_START_TIMEOUT_MS : WARM_TIMEOUT_MS

    try {
      const res = await fetch(url, {
        ...init,
        cache: 'no-store',
        signal: AbortSignal.timeout(timeout),
      })

      if (res.ok || !RETRYABLE_STATUS.has(res.status) || attempt === attempts - 1) {
        return res
      }

      await sleep(retryAfterMs(res) ?? backoffMs(attempt))
    } catch (error) {
      lastError = error
      if (attempt === attempts - 1) throw error
      await sleep(backoffMs(attempt))
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Backend request failed')
}