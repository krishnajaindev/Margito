import { NextRequest, NextResponse } from 'next/server'
import { BACKEND, setAuthCookie } from '../../../../lib/proxy'

export async function POST(req: NextRequest) {
  let body = '{}'
  try {
    body = await req.text()
  } catch {
    /* fall through with empty body */
  }

  let res: Response
  try {
    res = await fetch(`${BACKEND}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      cache: 'no-store'
    })
  } catch {
    return NextResponse.json({ detail: 'Margito backend is unreachable.' }, { status: 502 })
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
