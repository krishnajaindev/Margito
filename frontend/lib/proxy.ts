import { NextResponse } from 'next/server'

export const BACKEND = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000'
export const TOKEN_COOKIE = 'margito_token'

const COOKIE_MAX_AGE = 7 * 24 * 60 * 60

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge
  }
}

export function setAuthCookie(res: NextResponse, token: string): NextResponse {
  res.cookies.set(TOKEN_COOKIE, token, cookieOptions(COOKIE_MAX_AGE))
  return res
}

export function clearAuthCookie(res: NextResponse): NextResponse {
  res.cookies.set(TOKEN_COOKIE, '', cookieOptions(0))
  return res
}
