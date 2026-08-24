import { NextRequest, NextResponse } from 'next/server'
import { BACKEND, TOKEN_COOKIE } from '../../../../lib/proxy'

export async function GET(req: NextRequest) {
  const token = req.cookies.get(TOKEN_COOKIE)?.value
  if (!token) {
    return NextResponse.json(null)
  }

  let res: Response
  try {
    res = await fetch(`${BACKEND}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store'
    })
  } catch {
    return NextResponse.json({ detail: 'Margito backend is unreachable.' }, { status: 502 })
  }

  const data = await res.json().catch(() => null)
  if (data && res.ok) {
    data.access_token = token
  }
  return NextResponse.json(data, { status: res.status })
}
