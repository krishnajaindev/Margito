'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

export interface VoiceAgentCallbacks {
  onTranscript?: (messages: { role: string; content: string }[]) => void
  onReply?: (text: string, questionIndex: number, total: number) => void
  onReport?: (payload: {
    transcript: { role: string; content: string }[]
    report: unknown
    role_title: string | null
  }) => void
  onError?: (message: string) => void
  onStatus?: (state: VoiceAgentState) => void
}

export type VoiceAgentState = 'idle' | 'connecting' | 'listening' | 'processing' | 'speaking'

interface SpeechRecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onresult: ((event: unknown) => void) | null
  onend: (() => void) | null
  onerror: ((event: { error?: string }) => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

interface UseVoiceAgentResult {
  supported: boolean
  state: VoiceAgentState
  error: string | null
  start: (sessionId: string, callbacks: VoiceAgentCallbacks, options?: { initialText?: string; token?: string | null }) => void
  stop: () => void
}

function getRecognition(): SpeechRecognitionLike | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as Record<string, unknown>
  const Ctor = (w.SpeechRecognition ?? w.webkitSpeechRecognition) as (new () => SpeechRecognitionLike) | undefined
  return Ctor ? new Ctor() : null
}

function getWsBase(): string {
  if (typeof window === 'undefined') return ''
  const api = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000').replace(/\/$/, '')
  return api.replace(/^http/, 'ws')
}

function isSupported(): boolean {
  if (typeof window === 'undefined') return false
  return !!getRecognition() && typeof WebSocket !== 'undefined' && typeof Audio !== 'undefined'
}

function wordOverlap(text: string, reference: string): number {
  const words = text.toLowerCase().match(/[a-z']+/g) ?? []
  if (!words.length) return 0
  const refWords = reference.toLowerCase().match(/[a-z']+/g) ?? []
  if (!refWords.length) return 0
  const ref = new Set(refWords)
  return words.filter((w) => ref.has(w)).length / words.length
}

export function useVoiceAgent(): UseVoiceAgentResult {
  const [supported] = useState(isSupported)
  const [state, setState] = useState<VoiceAgentState>('idle')
  const [error, setError] = useState<string | null>(null)

  const wsRef = useRef<WebSocket | null>(null)
  const recRef = useRef<SpeechRecognitionLike | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const turnBufferRef = useRef<ArrayBuffer[]>([])
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const playingRef = useRef(false)
  const stateRef = useRef<VoiceAgentState>('idle')
  const activeRef = useRef(false)
  const assistantTextRef = useRef('')
  const callbacksRef = useRef<VoiceAgentCallbacks>({})

  const setStateSafe = useCallback((next: VoiceAgentState) => {
    stateRef.current = next
    setState(next)
    callbacksRef.current.onStatus?.(next)
  }, [])

  const stopAudio = useCallback(() => {
    const a = audioRef.current
    audioRef.current = null
    if (a) {
      try {
        a.pause()
        // Revoke the blob URL to prevent memory leaks on barge-in/interrupt.
        if (a.src?.startsWith('blob:')) {
          try { URL.revokeObjectURL(a.src) } catch { /* no-op */ }
        }
      } catch {
        /* no-op */
      }
      a.onended = null
      a.onerror = null
    }
    turnBufferRef.current = []
    playingRef.current = false
  }, [])

  const stop = useCallback(() => {
    activeRef.current = false
    const rec = recRef.current
    recRef.current = null
    if (rec) {
      try {
        rec.abort()
      } catch {
        /* no-op */
      }
    }
    stopAudio()
    const ws = wsRef.current
    wsRef.current = null
    if (ws) {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'stop' }))
        } catch {
          /* no-op */
        }
      }
      try {
        ws.close()
      } catch {
        /* no-op */
      }
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined)
      audioCtxRef.current = null
    }
    setStateSafe('idle')
  }, [setStateSafe, stopAudio])

  const send = useCallback((data: unknown) => {
    const ws = wsRef.current
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data))
    }
  }, [])

  const bargeIn = useCallback(() => {
    stopAudio()
    send({ type: 'interrupt' })
    setStateSafe('listening')
  }, [send, setStateSafe, stopAudio])

  const sendUserText = useCallback(
    (text: string) => {
      assistantTextRef.current = ''
      send({ type: 'user_text', text })
      setStateSafe('processing')
    },
    [send, setStateSafe]
  )

  const initRecognition = useCallback(() => {
    const rec = getRecognition()
    if (!rec) return
    recRef.current = rec
    rec.lang = 'en-US'
    rec.continuous = true
    rec.interimResults = true
    rec.maxAlternatives = 1

    rec.onresult = (evt: unknown) => {
      const e = evt as {
        resultIndex?: number
        results?: { length: number; [i: number]: { isFinal: boolean; [j: number]: { transcript: string } } }
      }
      if (!e.results || !e.results.length) return
      let interim = ''
      let final = ''
      const startIdx = e.resultIndex ?? 0
      for (let i = startIdx; i < e.results.length; i++) {
        const chunk = e.results[i]
        const transcript = chunk[0]?.transcript ?? ''
        if (chunk.isFinal) final += transcript
        else interim += transcript
      }
      // Barge-in: the user started talking while the agent was speaking.
      // Require substantial interim text (>8 chars) and low overlap to avoid
      // random word hallucinations triggering false barge-ins.
      if (
        stateRef.current === 'speaking' &&
        interim.trim().length >= 8 &&
        wordOverlap(interim, assistantTextRef.current) < 0.3
      ) {
        bargeIn()
      }
      // A completed utterance: ignore the agent's own voice echoing back.
      // Use strict 0.7 overlap threshold — the agent's speech typically shares
      // 70%+ of words with its own text, while random STT hallucinations share <30%.
      if (final.trim()) {
        if (wordOverlap(final, assistantTextRef.current) >= 0.7) {
          assistantTextRef.current = ''
          return
        }
        sendUserText(final.trim())
      }
    }

    rec.onend = () => {
      // Only restart recognition when we're actively listening — not during
      // agent speech or processing, which causes mic to pick up agent audio.
      if (activeRef.current && recRef.current === rec && stateRef.current === 'listening') {
        try {
          rec.start()
        } catch {
          /* already running */
        }
      }
    }

    rec.onerror = (ev) => {
      if (ev?.error === 'not-allowed' || ev?.error === 'service-not-allowed') {
        setError('Microphone access was denied. Please allow the microphone and try again.')
        callbacksRef.current.onError?.('Microphone access was denied.')
        stop()
      }
    }

    try {
      rec.start()
    } catch {
      /* no-op */
    }
  }, [bargeIn, sendUserText, setError, stop])

  const start = useCallback(
    (sessionId: string, callbacks: VoiceAgentCallbacks, options?: { initialText?: string; token?: string | null }) => {
      setError(null)
      callbacksRef.current = callbacks
      if (!supported) {
        setError('Hands-free voice is not supported in this browser (try Chrome or Edge).')
        return
      }

      activeRef.current = true
      assistantTextRef.current = options?.initialText?.trim() ?? ''

      // Unlock audio output (Chrome requires a user-gesture context).
      try {
        const ctx = new AudioContext()
        audioCtxRef.current = ctx
        void ctx.resume().catch(() => undefined)
      } catch {
        /* no-op */
      }

      const wsBase = getWsBase()
      const tokenParam = options?.token ? `?token=${encodeURIComponent(options.token)}` : ''
      const wsUrl = `${wsBase}/interview/sessions/${sessionId}/ws${tokenParam}`
      const ws = new WebSocket(wsUrl)
      wsRef.current = ws
      setStateSafe('connecting')

      ws.onopen = () => {
        // Guard: if the user ended the session while connecting, don't start mic.
        if (!activeRef.current) {
          try { ws.close() } catch { /* no-op */ }
          return
        }
        setStateSafe('listening')
        initRecognition()
      }

      ws.onmessage = (event) => {
        if (typeof event.data !== 'string') {
          if (event.data instanceof Blob) {
            event.data.arrayBuffer().then((buf) => {
              turnBufferRef.current.push(buf)
            })
          } else if (event.data instanceof ArrayBuffer) {
            turnBufferRef.current.push(event.data.slice(0))
          }
          return
        }
        try {
          const msg = JSON.parse(event.data) as Record<string, unknown>
          if (msg.type === 'turn_start') {
            turnBufferRef.current = []
            if (msg.greeting !== true) assistantTextRef.current = ''
            if (stateRef.current !== 'speaking') setStateSafe('processing')
          } else if (msg.type === 'partial') {
            if (typeof msg.text === 'string') assistantTextRef.current = msg.text
          } else if (msg.type === 'turn_end') {
            if (Array.isArray(msg.transcript)) {
              callbacksRef.current.onTranscript?.(msg.transcript as { role: string; content: string }[])
            }
            if (typeof msg.reply === 'string' && msg.reply) {
              callbacksRef.current.onReply?.(
                msg.reply,
                Number(msg.question_index ?? 0),
                Number(msg.total_questions ?? 0)
              )
              assistantTextRef.current = msg.reply
            }
            const chunks = turnBufferRef.current
            turnBufferRef.current = []
            if (chunks.length > 0) {
              const blob = new Blob(chunks, { type: 'audio/mpeg' })
              const url = URL.createObjectURL(blob)
              playingRef.current = true
              setStateSafe('speaking')
              const audio = new Audio(url)
              audioRef.current = audio
              const done = () => {
                URL.revokeObjectURL(url)
                if (audioRef.current === audio) audioRef.current = null
                playingRef.current = false
                if (stateRef.current === 'speaking') {
                  setStateSafe('listening')
                }
              }
              audio.onended = done
              audio.onerror = done
              audio.play().catch(done)
            } else if (stateRef.current !== 'listening') {
              setStateSafe('listening')
            }
          } else if (msg.type === 'report') {
            callbacksRef.current.onReport?.({
              transcript: (msg.transcript as { role: string; content: string }[]) ?? [],
              report: msg.report,
              role_title: (msg.role_title as string | null) ?? null,
            })
            activeRef.current = false
            stopAudio()
            ws.close()
          } else if (msg.type === 'error') {
            setError(String(msg.message ?? 'Something went wrong.'))
            callbacksRef.current.onError?.(String(msg.message ?? 'Something went wrong.'))
            stop()
          }
        } catch {
          /* ignore malformed frames */
        }
      }

      ws.onerror = () => {
        setError('Could not reach the voice agent. Is the backend running?')
        stop()
      }

      ws.onclose = () => {
        stopAudio()
        const rec = recRef.current
        recRef.current = null
        if (rec) {
          try {
            rec.abort()
          } catch {
            /* no-op */
          }
        }
        if (wsRef.current === ws) {
          wsRef.current = null
          activeRef.current = false
          setStateSafe('idle')
        }
      }
    },
    [supported, setStateSafe, initRecognition, stop, stopAudio]
  )

  useEffect(() => {
    if (!supported) return
    return () => {
      activeRef.current = false
      const rec = recRef.current
      recRef.current = null
      if (rec) {
        try {
          rec.abort()
        } catch {
          /* no-op */
        }
      }
      stopAudio()
      if (wsRef.current) {
        try {
          wsRef.current.close()
        } catch {
          /* no-op */
        }
        wsRef.current = null
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => undefined)
        audioCtxRef.current = null
      }
    }
  }, [supported, stopAudio])

  // When state transitions to 'listening', ensure recognition is running.
  // This handles the case where recognition stopped during agent speech.
  useEffect(() => {
    if (state === 'listening' && activeRef.current && !recRef.current) {
      initRecognition()
    }
  }, [state, initRecognition])

  return { supported, state, error, start, stop }
}
