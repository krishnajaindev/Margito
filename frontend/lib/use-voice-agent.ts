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

/** Chain-play audio blobs sequentially. Returns a stop function. */
function createAudioQueue() {
  let current: HTMLAudioElement | null = null
  let stopped = false
  let pending: Array<{ blob: Blob; onDone: () => void }> = []

  function playNext(blob: Blob, onDone: () => void) {
    if (stopped || blob.size === 0) { onDone(); return }
    // If something is already playing, queue this one.
    if (current) {
      pending.push({ blob, onDone })
      return
    }
    play(blob, onDone)
  }

  function play(blob: Blob, onDone: () => void) {
    if (stopped || blob.size === 0) { onDone(); return }
    const url = URL.createObjectURL(blob)
    const audio = new Audio(url)
    current = audio
    audio.onended = () => {
      URL.revokeObjectURL(url)
      current = null
      onDone()
      // Play next in queue if any.
      if (pending.length > 0 && !stopped) {
        const next = pending.shift()!
        play(next.blob, next.onDone)
      }
    }
    audio.onerror = () => {
      URL.revokeObjectURL(url)
      current = null
      onDone()
      if (pending.length > 0 && !stopped) {
        const next = pending.shift()!
        play(next.blob, next.onDone)
      }
    }
    audio.play().catch(() => {
      URL.revokeObjectURL(url)
      current = null
      onDone()
      if (pending.length > 0 && !stopped) {
        const next = pending.shift()!
        play(next.blob, next.onDone)
      }
    })
  }

  function stop() {
    stopped = true
    pending = []
    if (current) {
      try { current.pause() } catch { /* no-op */ }
      if (current.src?.startsWith('blob:')) {
        try { URL.revokeObjectURL(current.src) } catch { /* no-op */ }
      }
      current.onended = null
      current.onerror = null
      current = null
    }
  }

  return { playNext, stop, get playing() { return current !== null || pending.length > 0 } }
}

export function useVoiceAgent(): UseVoiceAgentResult {
  const [supported] = useState(isSupported)
  const [state, setState] = useState<VoiceAgentState>('idle')
  const [error, setError] = useState<string | null>(null)

  const wsRef = useRef<WebSocket | null>(null)
  const recRef = useRef<SpeechRecognitionLike | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const stateRef = useRef<VoiceAgentState>('idle')
  const activeRef = useRef(false)
  const assistantTextRef = useRef('')
  const callbacksRef = useRef<VoiceAgentCallbacks>({})

  // Streaming audio: accumulate chunks per-sentence, play on partial/turn_end.
  const audioChunksRef = useRef<ArrayBuffer[]>([])
  const audioQueueRef = useRef<ReturnType<typeof createAudioQueue> | null>(null)
  const audioPlayedRef = useRef(false)

  const setStateSafe = useCallback((next: VoiceAgentState) => {
    stateRef.current = next
    setState(next)
    callbacksRef.current.onStatus?.(next)
  }, [])

  const stopAllAudio = useCallback(() => {
    audioQueueRef.current?.stop()
    audioQueueRef.current = null
    audioChunksRef.current = []
    audioPlayedRef.current = false
  }, [])

  /** Flush accumulated audio chunks and play them. */
  const flushAudio = useCallback(() => {
    const chunks = audioChunksRef.current
    audioChunksRef.current = []
    if (chunks.length === 0) return

    const blob = new Blob(chunks, { type: 'audio/mpeg' })
    if (blob.size === 0) return

    audioPlayedRef.current = true
    if (!audioQueueRef.current) {
      audioQueueRef.current = createAudioQueue()
    }
    audioQueueRef.current.playNext(blob, () => {
      // After this chunk finishes, check if there's more to play.
      // If not and we're still in speaking state, the turn_end handler
      // will handle the transition.
    })
  }, [])

  const stop = useCallback(() => {
    activeRef.current = false
    const rec = recRef.current
    recRef.current = null
    if (rec) {
      try { rec.abort() } catch { /* no-op */ }
    }
    stopAllAudio()
    const ws = wsRef.current
    wsRef.current = null
    if (ws) {
      if (ws.readyState === WebSocket.OPEN) {
        try { ws.send(JSON.stringify({ type: 'stop' })) } catch { /* no-op */ }
      }
      try { ws.close() } catch { /* no-op */ }
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined)
      audioCtxRef.current = null
    }
    setStateSafe('idle')
  }, [setStateSafe, stopAllAudio])

  const send = useCallback((data: unknown) => {
    const ws = wsRef.current
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data))
    }
  }, [])

  const bargeIn = useCallback(() => {
    stopAllAudio()
    send({ type: 'interrupt' })
    setStateSafe('listening')
  }, [send, setStateSafe, stopAllAudio])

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
      // Barge-in: user started talking while agent speaks.
      // Require substantial text to avoid random-word hallucinations.
      if (
        stateRef.current === 'speaking' &&
        interim.trim().length >= 8 &&
        wordOverlap(interim, assistantTextRef.current) < 0.3
      ) {
        bargeIn()
      }
      // Completed utterance: filter out echo of agent's own voice.
      if (final.trim()) {
        if (wordOverlap(final, assistantTextRef.current) >= 0.7) {
          assistantTextRef.current = ''
          return
        }
        sendUserText(final.trim())
      }
    }

    rec.onend = () => {
      // Only restart when actually listening — not during agent speech.
      if (activeRef.current && recRef.current === rec && stateRef.current === 'listening') {
        try { rec.start() } catch { /* already running */ }
      }
    }

    rec.onerror = (ev) => {
      if (ev?.error === 'not-allowed' || ev?.error === 'service-not-allowed') {
        setError('Microphone access was denied. Please allow the microphone and try again.')
        callbacksRef.current.onError?.('Microphone access was denied.')
        stop()
      }
    }

    try { rec.start() } catch { /* no-op */ }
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
      } catch { /* no-op */ }

      const wsBase = getWsBase()
      const tokenParam = options?.token ? `?token=${encodeURIComponent(options.token)}` : ''
      const wsUrl = `${wsBase}/interview/sessions/${sessionId}/ws${tokenParam}`
      const ws = new WebSocket(wsUrl)
      wsRef.current = ws
      setStateSafe('connecting')

      ws.onopen = () => {
        if (!activeRef.current) {
          try { ws.close() } catch { /* no-op */ }
          return
        }
        // Don't start mic here — wait for greeting audio to finish.
        // The turn_end handler will transition to 'listening'.
        setStateSafe('processing')
      }

      ws.onmessage = (event) => {
        // Binary audio chunks: accumulate for streaming playback.
        if (typeof event.data !== 'string') {
          if (event.data instanceof Blob) {
            event.data.arrayBuffer().then((buf) => {
              audioChunksRef.current.push(buf)
            })
          } else if (event.data instanceof ArrayBuffer) {
            audioChunksRef.current.push(event.data.slice(0))
          }
          return
        }

        try {
          const msg = JSON.parse(event.data) as Record<string, unknown>

          if (msg.type === 'turn_start') {
            // New turn: clear any leftover audio, prepare for fresh chunks.
            audioChunksRef.current = []
            audioPlayedRef.current = false
            if (msg.greeting !== true) {
              assistantTextRef.current = ''
              // User spoke and is getting a response — show processing.
              setStateSafe('processing')
            }
            // For greeting: stay in current state, turn_end will handle transition.

          } else if (msg.type === 'partial') {
            if (typeof msg.text === 'string') assistantTextRef.current = msg.text
            // A partial message means a sentence just completed TTS on the
            // backend. Flush accumulated audio so it plays immediately.
            flushAudio()
            // Ensure we're in speaking state while audio is playing.
            if (stateRef.current !== 'speaking' && stateRef.current !== 'idle') {
              setStateSafe('speaking')
            }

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
            // Flush any remaining audio chunks.
            flushAudio()

            // After all audio finishes playing, transition to listening.
            const waitForAudio = () => {
              if (audioQueueRef.current?.playing) {
                setTimeout(waitForAudio, 100)
              } else {
                stopAllAudio()
                if (stateRef.current !== 'idle') {
                  setStateSafe('listening')
                }
              }
            }
            if (audioPlayedRef.current) {
              setStateSafe('speaking')
              waitForAudio()
            } else {
              // No audio (TTS failed) — go straight to listening.
              if (stateRef.current !== 'idle') {
                setStateSafe('listening')
              }
            }

          } else if (msg.type === 'report') {
            callbacksRef.current.onReport?.({
              transcript: (msg.transcript as { role: string; content: string }[]) ?? [],
              report: msg.report,
              role_title: (msg.role_title as string | null) ?? null,
            })
            activeRef.current = false
            stopAllAudio()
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
        stopAllAudio()
        const rec = recRef.current
        recRef.current = null
        if (rec) {
          try { rec.abort() } catch { /* no-op */ }
        }
        if (wsRef.current === ws) {
          wsRef.current = null
          activeRef.current = false
          setStateSafe('idle')
        }
      }
    },
    [supported, setStateSafe, initRecognition, stop, stopAllAudio, flushAudio]
  )

  useEffect(() => {
    if (!supported) return
    return () => {
      activeRef.current = false
      const rec = recRef.current
      recRef.current = null
      if (rec) {
        try { rec.abort() } catch { /* no-op */ }
      }
      stopAllAudio()
      if (wsRef.current) {
        try { wsRef.current.close() } catch { /* no-op */ }
        wsRef.current = null
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => undefined)
        audioCtxRef.current = null
      }
    }
  }, [supported, stopAllAudio])

  // When state transitions to 'listening', ensure recognition is running.
  useEffect(() => {
    if (state === 'listening' && activeRef.current && !recRef.current) {
      initRecognition()
    }
  }, [state, initRecognition])

  return { supported, state, error, start, stop }
}
