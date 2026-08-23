import { NextRequest, NextResponse } from 'next/server'
import { BACKEND, TOKEN_COOKIE } from '../../../lib/proxy'

async function proxy(req: NextRequest) {
  const pathname = req.nextUrl.pathname.replace(/^\/api/, '')
  const url = `${BACKEND}${pathname}${req.nextUrl.search}`
  const token = req.cookies.get(TOKEN_COOKIE)?.value

  const contentType = req.headers.get('content-type') ?? ''
  const isMultipart = contentType.startsWith('multipart/form-data')

  const headers: Record<string, string> = {}
  if (token) headers.Authorization = `Bearer ${token}`
  // Only force JSON for non-file payloads; multipart bodies must keep the
  // browser-generated boundary so the backend can parse the upload.
  if (!isMultipart) headers['Content-Type'] = 'application/json'
  if (isMultipart) headers['Content-Type'] = contentType

  let body: BodyInit | undefined
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    body = isMultipart ? Buffer.from(await req.arrayBuffer()) : await req.text()
  }

  let res: Response
  try {
    res = await fetch(url, {
      method: req.method,
      headers,
      body,
      cache: 'no-store'
    })
  } catch {
    return NextResponse.json({ detail: 'Margito backend is unreachable.' }, { status: 502 })
  }

  // Handle binary responses (PDF, images, etc.) — forward raw bytes
  const resContentType = res.headers.get('content-type') ?? ''
  if (resContentType.includes('application/pdf') || resContentType.includes('image/') || resContentType.includes('octet-stream')) {
    const buffer = await res.arrayBuffer()
    return new NextResponse(buffer, {
      status: res.status,
      headers: {
        'Content-Type': resContentType,
        ...(res.headers.get('content-disposition') ? { 'Content-Disposition': res.headers.get('content-disposition')! } : {}),
      },
    })
  }

  // JSON responses
  const data = await res.json().catch(() => null)
  return NextResponse.json(data, { status: res.status })
}

export const GET = proxy
export const POST = proxy
export const PUT = proxy
export const DELETE = proxy
