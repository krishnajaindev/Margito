import { NextRequest, NextResponse } from 'next/server'

const PROTECTED_PATHS = ['/dashboard', '/onboarding', '/recommendations', '/roadmap', '/resume', '/interview', '/verify-skills']

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl
  if (!PROTECTED_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return NextResponse.next()
  }

  const token = req.cookies.get('margito_token')?.value
  if (!token) {
    const loginUrl = new URL('/login', req.url)
    loginUrl.searchParams.set('next', pathname)
    return NextResponse.redirect(loginUrl)
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/dashboard/:path*', '/onboarding/:path*', '/recommendations/:path*', '/roadmap/:path*', '/resume/:path*', '/interview/:path*', '/verify-skills/:path*']
}
