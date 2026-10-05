const PROXY_PREFIX = '/api'

/**
 * Statuses that usually mean "the free-tier backend is cold-starting" rather
 * than "the request was wrong". The proxy already retries these server-side,
 * so reaching one here means every attempt was exhausted.
 */
const TRANSIENT_STATUS = new Set([429, 502, 503, 504])

const WAKING_MESSAGE =
  'The Margito backend is waking up (free hosting tier). This takes up to a minute — please try again.'

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

function proxyPath(path: string): string {
  return path.startsWith(PROXY_PREFIX) ? path : `${PROXY_PREFIX}${path}`
}

function formatDetail(detail: unknown): string {
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    const parts = detail
      .map((item) => {
        if (typeof item === 'string') return item
        if (item && typeof item === 'object') {
          const anyItem = item as { msg?: unknown; loc?: unknown }
          if (typeof anyItem.msg === 'string') {
            return anyItem.msg.replace(/^Value error,\s*/i, '')
          }
        }
        return null
      })
      .filter((p): p is string => typeof p === 'string' && p.length > 0)
    if (parts.length > 0) return parts.join(' ')
  }
  return ''
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(proxyPath(path), { ...init, cache: 'no-store' })
  } catch {
    throw new ApiError('Could not reach the Margito service. Is the backend running?', 0)
  }
  if (!res.ok) {
    // Prefer the server's specific message, but never surface a raw 429 for a
    // cold start — it reads like the app is broken rather than waking up.
    let detail = TRANSIENT_STATUS.has(res.status) ? WAKING_MESSAGE : `Request failed (${res.status}).`
    try {
      const body = await res.json()
      const formatted = formatDetail(body?.detail)
      if (formatted && !TRANSIENT_STATUS.has(res.status)) detail = formatted
    } catch {
      /* ignore parse errors */
    }
    throw new ApiError(detail, res.status)
  }
  return res.json()
}

export async function apiGet<T>(path: string): Promise<T> {
  return request<T>(path)
}

export async function apiPost<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })
}

export async function apiPut<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })
}

export async function apiDelete<T>(path: string, params?: Record<string, string>): Promise<T> {
  let url = path
  if (params) {
    const qs = new URLSearchParams(params).toString()
    if (qs) url += `?${qs}`
  }
  return request<T>(url, { method: 'DELETE' })
}

export async function apiUpload<T>(path: string, formData: FormData): Promise<T> {
  // No Content-Type header: the browser sets the multipart boundary itself.
  return request<T>(path, { method: 'POST', body: formData })
}

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  return 'Something went wrong. Please try again.'
}
