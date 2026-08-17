import { NextResponse } from 'next/server'
import { clearAuthCookie } from '../../../../lib/proxy'

export async function POST() {
  return clearAuthCookie(NextResponse.json({ ok: true }))
}
