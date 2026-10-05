import { NextRequest, NextResponse } from 'next/server'
import { BACKEND, TOKEN_COOKIE } from '../../../../lib/proxy'
import { fetchBackend } from '../../../../lib/backend-fetch'

// This runs on every authenticated page load, so it must tolerate a cold start.
export const maxDuration = 300

export async function GET(req: NextRequest) {
  const token = req.cookies.get(TOKEN_COOKIE)?.value
  if (!token) {
    return NextResponse.json(null)
  }

  let res: Response
  try {
    res = await fetchBackend(`${BACKEND}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` }
    })
  } catch {
    return NextResponse.json(
      { detail: 'Margito backend is unreachable. It may be starting up — please try again in a moment.' },
      { status: 503 },
    )
  }

  const data = await res.json().catch(() => null)
  if (data && res.ok) {
    data.access_token = token
  }
  return NextResponse.json(data, { status: res.status })
}
