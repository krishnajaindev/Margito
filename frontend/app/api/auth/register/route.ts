import { NextRequest, NextResponse } from 'next/server'
import { BACKEND, setAuthCookie } from '../../../../lib/proxy'
import { fetchBackend } from '../../../../lib/backend-fetch'

// Cold starts on the free backend tier can take ~90s to boot.
export const maxDuration = 300

export async function POST(req: NextRequest) {
  let body = '{}'
  try {
    body = await req.text()
  } catch {
    /* fall through with empty body */
  }

  let res: Response
  try {
    res = await fetchBackend(`${BACKEND}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    })
  } catch {
    return NextResponse.json(
      { detail: 'Margito backend is unreachable. It may be starting up — please try again in a moment.' },
      { status: 503 },
    )
  }

  const data = await res.json().catch(() => null)
  if (!res.ok) {
    return NextResponse.json(data ?? { detail: 'Registration failed.' }, { status: res.status })
  }
  if (!data?.access_token) {
    return NextResponse.json({ detail: 'Invalid response from auth service.' }, { status: 502 })
  }

  return setAuthCookie(NextResponse.json(data), data.access_token)
}
