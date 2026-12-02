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
  interimTranscript: string
  start: (sessionId: string, callbacks: VoiceAgentCallbacks, options?: { initialText?: string; token?: string | null }) => void
  stop: () => void
  skipSpeaking: () => void
  commitAnswerNow: () => void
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

function splitIntoSentences(text: string): string[] {
  const cleaned = text.replace(/[*_`#]+/g, '').replace(/\s+/g, ' ').trim()
  if (!cleaned) return []
  const parts = cleaned.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [cleaned]
  return parts.map((p) => p.trim()).filter(Boolean)
}

function pickBestEnglishVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices.length) return null
  const en = voices.filter((v) => v.lang?.toLowerCase().startsWith('en'))
  if (!en.length) return voices[0] ?? null
  return (
    en.find((v) => /natural|neural|emma|aria|jenny|google us english|samantha/i.test(v.name)) ??
    en.find((v) => v.lang.toLowerCase() === 'en-us') ??
    en[0]
  )
}

/** Chain-play server MP3 audio blobs sequentially and track whether audio actually played. */
function createAudioQueue() {
  let current: HTMLAudioElement | null = null
  let stopped = false
  let everPlayed = false
  let pending: Array<{ blob: Blob; onDone: () => void }> = []

  function playNext(blob: Blob, onDone: () => void) {
    if (stopped || blob.size === 0) { onDone(); return }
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
    const advance = () => {
      URL.revokeObjectURL(url)
      current = null
      onDone()
      if (pending.length > 0 && !stopped) {
        const next = pending.shift()!
        play(next.blob, next.onDone)
      }
    }
    audio.onplaying = () => {
      everPlayed = true
    }
    audio.onended = advance
    audio.onerror = advance
    audio.play().then(() => {
      everPlayed = true
    }).catch(advance)
  }

  function stop() {
    stopped = true
    pending = []
    if (current) {
      try { current.pause() } catch { /* no-op */ }
      if (current.src?.startsWith('blob:')) {
        try { URL.revokeObjectURL(current.src) } catch { /* no-op */ }
      }
      current.onplaying = null
      current.onended = null
      current.onerror = null
      current = null
    }
  }

  return {
    playNext,
    stop,
    get playing() { return current !== null || pending.length > 0 },
    get everPlayed() { return everPlayed },
  }
}

const UTTERANCE_DEBOUNCE_MS = 1200
const POST_SPEECH_MIC_DELAY_MS = 380

export function useVoiceAgent(): UseVoiceAgentResult {
  const [supported] = useState(isSupported)
  const [state, setState] = useState<VoiceAgentState>('idle')
  const [error, setError] = useState<string | null>(null)
  const [interimTranscript, setInterimTranscript] = useState('')

  const wsRef = useRef<WebSocket | null>(null)
  const recRef = useRef<SpeechRecognitionLike | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const stateRef = useRef<VoiceAgentState>('idle')
  const activeRef = useRef(false)
  const assistantTextRef = useRef('')
  const callbacksRef = useRef<VoiceAgentCallbacks>({})

  // Speech recognition utterance buffer & timers
  const pendingUtteranceRef = useRef('')
  const utteranceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const postSpeechTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Browser SpeechSynthesis fallback tracking
  const browserSpeechTokenRef = useRef(0)
  const browserKeepAliveRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // Server streaming MP3 audio queue
  const audioChunksRef = useRef<ArrayBuffer[]>([])
  const audioQueueRef = useRef<ReturnType<typeof createAudioQueue> | null>(null)
  const audioReceivedRef = useRef(false)

  const clearTimers = useCallback(() => {
    if (utteranceTimerRef.current) {
      clearTimeout(utteranceTimerRef.current)
      utteranceTimerRef.current = null
    }
    if (postSpeechTimerRef.current) {
      clearTimeout(postSpeechTimerRef.current)
      postSpeechTimerRef.current = null
    }
    if (browserKeepAliveRef.current) {
      clearInterval(browserKeepAliveRef.current)
      browserKeepAliveRef.current = null
    }
  }, [])

  const stopRecognition = useCallback(() => {
    const rec = recRef.current
    recRef.current = null
    if (rec) {
      try { rec.abort() } catch { /* no-op */ }
    }
  }, [])

  const cancelBrowserSpeech = useCallback(() => {
    browserSpeechTokenRef.current += 1
    if (browserKeepAliveRef.current) {
      clearInterval(browserKeepAliveRef.current)
      browserKeepAliveRef.current = null
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel() } catch { /* no-op */ }
    }
  }, [])

  const setStateSafe = useCallback((next: VoiceAgentState) => {
    stateRef.current = next
    setState(next)
    callbacksRef.current.onStatus?.(next)
  }, [])

  const stopAllAudio = useCallback(() => {
    audioQueueRef.current?.stop()
    audioQueueRef.current = null
    audioChunksRef.current = []
    audioReceivedRef.current = false
    cancelBrowserSpeech()
  }, [cancelBrowserSpeech])

  const enterListeningAfterDelay = useCallback(() => {
    if (postSpeechTimerRef.current) clearTimeout(postSpeechTimerRef.current)
    postSpeechTimerRef.current = setTimeout(() => {
      if (activeRef.current && stateRef.current !== 'idle' && stateRef.current !== 'processing') {
        setStateSafe('listening')
      }
    }, POST_SPEECH_MIC_DELAY_MS)
  }, [setStateSafe])

  /** Fallback: speak text using browser SpeechSynthesis when server edge-tts is unavailable/blocked. */
  const speakWithBrowserTTS = useCallback(
    (text: string, onDone: () => void) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        // No TTS available at all: brief reading pause before opening mic
        setTimeout(onDone, 2200)
        return
      }
      const sentences = splitIntoSentences(text)
      if (!sentences.length) {
        onDone()
        return
      }

      const token = ++browserSpeechTokenRef.current
      try { window.speechSynthesis.cancel() } catch { /* no-op */ }
      const voices = window.speechSynthesis.getVoices()
      const preferred = pickBestEnglishVoice(voices)

      if (browserKeepAliveRef.current) clearInterval(browserKeepAliveRef.current)
      browserKeepAliveRef.current = setInterval(() => {
        if (browserSpeechTokenRef.current !== token) return
        try {
          if (window.speechSynthesis.paused) window.speechSynthesis.resume()
        } catch { /* no-op */ }
      }, 4000)

      let finished = false
      const finish = () => {
        if (finished || browserSpeechTokenRef.current !== token) return
        finished = true
        if (browserKeepAliveRef.current) {
          clearInterval(browserKeepAliveRef.current)
          browserKeepAliveRef.current = null
        }
        onDone()
      }

      const speakIdx = (idx: number) => {
        if (browserSpeechTokenRef.current !== token || !activeRef.current) return
        if (idx >= sentences.length) {
          finish()
          return
        }
        const sentence = sentences[idx]
        const u = new SpeechSynthesisUtterance(sentence)
        u.lang = preferred?.lang || 'en-US'
        u.rate = 1.0
        u.pitch = 1.0
        u.volume = 1.0
        if (preferred) u.voice = preferred

        u.onend = () => {
          if (browserSpeechTokenRef.current !== token) return
          speakIdx(idx + 1)
        }
        u.onerror = () => {
          if (browserSpeechTokenRef.current !== token) return
          speakIdx(idx + 1)
        }
        try {
          window.speechSynthesis.speak(u)
        } catch {
          finish()
        }
      }

      speakIdx(0)
    },
    []
  )

  /** Flush accumulated server MP3 chunks and play them. */
  const flushAudio = useCallback(() => {
    const chunks = audioChunksRef.current
    audioChunksRef.current = []
    if (chunks.length === 0) return

    const blob = new Blob(chunks, { type: 'audio/mpeg' })
    if (blob.size === 0) return

    audioReceivedRef.current = true
    stopRecognition()
    if (!audioQueueRef.current) {
      audioQueueRef.current = createAudioQueue()
    }
    audioQueueRef.current.playNext(blob, () => {
      // turn_end handler monitors queue completion
    })
  }, [stopRecognition])

  const send = useCallback((data: unknown) => {
    const ws = wsRef.current
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data))
    }
  }, [])

  const stop = useCallback(() => {
    activeRef.current = false
    clearTimers()
    pendingUtteranceRef.current = ''
    setInterimTranscript('')
    stopRecognition()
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
  }, [clearTimers, setStateSafe, stopAllAudio, stopRecognition])

  const skipSpeaking = useCallback(() => {
    if (!activeRef.current) return
    stopAllAudio()
    send({ type: 'interrupt' })
    setStateSafe('listening')
  }, [send, setStateSafe, stopAllAudio])

  const sendUserText = useCallback(
    (text: string) => {
      const cleaned = text.trim()
      if (!cleaned) return
      clearTimers()
      pendingUtteranceRef.current = ''
      setInterimTranscript('')
      assistantTextRef.current = ''
      // Close mic immediately while backend generates & speaks the next turn!
      stopRecognition()
      send({ type: 'user_text', text: cleaned })
      setStateSafe('processing')
    },
    [clearTimers, send, setStateSafe, stopRecognition]
  )

  const commitAnswerNow = useCallback(() => {
    const toSend = (pendingUtteranceRef.current || interimTranscript).trim()
    if (toSend && stateRef.current === 'listening') {
      sendUserText(toSend)
    }
  }, [interimTranscript, sendUserText])

  const initRecognition = useCallback(() => {
    // STRICT TURN-TAKING: never open mic unless we are explicitly in 'listening' state.
    if (!activeRef.current || stateRef.current !== 'listening') return
    stopRecognition()
    const rec = getRecognition()
    if (!rec) return
    recRef.current = rec
    rec.lang = 'en-US'
    rec.continuous = true
    rec.interimResults = true
    rec.maxAlternatives = 1

    rec.onresult = (evt: unknown) => {
      if (stateRef.current !== 'listening') return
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

      const preview = `${pendingUtteranceRef.current} ${final} ${interim}`.replace(/\s+/g, ' ').trim()
      setInterimTranscript(preview)

      if (final.trim()) {
        pendingUtteranceRef.current = `${pendingUtteranceRef.current} ${final.trim()}`.trim()
        if (utteranceTimerRef.current) clearTimeout(utteranceTimerRef.current)
        utteranceTimerRef.current = setTimeout(() => {
          const toSend = pendingUtteranceRef.current.trim()
          if (toSend && stateRef.current === 'listening') {
            sendUserText(toSend)
          }
        }, UTTERANCE_DEBOUNCE_MS)
      }
    }

    rec.onend = () => {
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
  }, [sendUserText, stop, stopRecognition])

  const start = useCallback(
    (sessionId: string, callbacks: VoiceAgentCallbacks, options?: { initialText?: string; token?: string | null }) => {
      setError(null)
      setInterimTranscript('')
      pendingUtteranceRef.current = ''
      clearTimers()
      stopRecognition()
      stopAllAudio()
      callbacksRef.current = callbacks
      if (!supported) {
        setError('Hands-free voice is not supported in this browser (try Chrome or Edge).')
        return
      }

      activeRef.current = true
      assistantTextRef.current = options?.initialText?.trim() ?? ''

      // Unlock BOTH Web Audio and browser SpeechSynthesis inside the user-gesture click!
      try {
        const ctx = new AudioContext()
        audioCtxRef.current = ctx
        void ctx.resume().catch(() => undefined)
      } catch { /* no-op */ }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          const u = new SpeechSynthesisUtterance('')
          u.volume = 0
          window.speechSynthesis.speak(u)
          window.speechSynthesis.cancel()
        } catch { /* no-op */ }
      }

      const wsBase = getWsBase()
      const tokenParam = options?.token ? `?token=${encodeURIComponent(options.token)}` : ''
      const wsUrl = `${wsBase}/interview/sessions/${sessionId}/ws${tokenParam}`
      const ws = new WebSocket(wsUrl)
      ws.binaryType = 'arraybuffer'
      wsRef.current = ws
      setStateSafe('connecting')

      ws.onopen = () => {
        if (!activeRef.current) {
          try { ws.close() } catch { /* no-op */ }
          return
        }
        setStateSafe('processing')
      }

      ws.onmessage = (event) => {
        if (typeof event.data !== 'string') {
          if (event.data instanceof ArrayBuffer) {
            audioChunksRef.current.push(event.data.slice(0))
          } else if (event.data instanceof Blob) {
            event.data.arrayBuffer().then((buf) => {
              audioChunksRef.current.push(buf)
            })
          }
          return
        }

        try {
          const msg = JSON.parse(event.data) as Record<string, unknown>

          if (msg.type === 'turn_start') {
            stopRecognition()
            stopAllAudio()
            audioChunksRef.current = []
            audioReceivedRef.current = false
            if (msg.greeting !== true) {
              assistantTextRef.current = ''
            }
            setStateSafe('processing')

          } else if (msg.type === 'partial') {
            if (typeof msg.text === 'string') assistantTextRef.current = msg.text
            flushAudio()
            if (audioReceivedRef.current && stateRef.current !== 'speaking' && stateRef.current !== 'idle') {
              stopRecognition()
              setStateSafe('speaking')
            }

          } else if (msg.type === 'turn_end') {
            if (Array.isArray(msg.transcript)) {
              callbacksRef.current.onTranscript?.(msg.transcript as { role: string; content: string }[])
            }
            const replyText = typeof msg.reply === 'string' && msg.reply ? msg.reply : assistantTextRef.current
            if (typeof msg.reply === 'string' && msg.reply) {
              callbacksRef.current.onReply?.(
                msg.reply,
                Number(msg.question_index ?? 0),
                Number(msg.total_questions ?? 0)
              )
              assistantTextRef.current = msg.reply
            }

            // Flush any remaining server MP3 chunks
            flushAudio()
            stopRecognition()

            const isDone = Boolean(msg.done)
            const onSpeechFinished = () => {
              stopAllAudio()
              if (!isDone && activeRef.current && stateRef.current !== 'idle') {
                enterListeningAfterDelay()
              }
            }

            // If server edge-tts sent MP3 audio, wait for it to finish;
            // if server TTS failed/blocked (0 bytes or autoplay error), seamlessly speak via browser TTS!
            if (audioReceivedRef.current && audioQueueRef.current) {
              setStateSafe('speaking')
              const startedAt = Date.now()
              const waitForAudio = () => {
                if (!activeRef.current || stateRef.current !== 'speaking') return
                const q = audioQueueRef.current
                if (q?.playing) {
                  setTimeout(waitForAudio, 120)
                } else if (!q?.everPlayed && Date.now() - startedAt < 1500 && replyText) {
                  // Server MP3 failed to play (e.g., invalid/blocked audio) -> fall back to browser TTS
                  speakWithBrowserTTS(replyText, onSpeechFinished)
                } else {
                  onSpeechFinished()
                }
              }
              setTimeout(waitForAudio, 150)
            } else if (replyText) {
              // No server MP3 arrived (edge-tts blocked on Render) -> speak with browser TTS!
              setStateSafe('speaking')
              speakWithBrowserTTS(replyText, onSpeechFinished)
            } else {
              onSpeechFinished()
            }

          } else if (msg.type === 'report') {
            callbacksRef.current.onReport?.({
              transcript: (msg.transcript as { role: string; content: string }[]) ?? [],
              report: msg.report,
              role_title: (msg.role_title as string | null) ?? null,
            })
            activeRef.current = false
            stopRecognition()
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
        clearTimers()
        stopRecognition()
        if (wsRef.current === ws) {
          wsRef.current = null
          activeRef.current = false
          setStateSafe('idle')
        }
      }
    },
    [
      supported,
      clearTimers,
      stopRecognition,
      stopAllAudio,
      setStateSafe,
      flushAudio,
      enterListeningAfterDelay,
      speakWithBrowserTTS,
      stop,
    ]
  )

  useEffect(() => {
    if (!supported) return
    return () => {
      activeRef.current = false
      clearTimers()
      stopRecognition()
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
  }, [supported, clearTimers, stopRecognition, stopAllAudio])

  // Open mic ONLY when state is 'listening', and immediately close it for any other state.
  useEffect(() => {
    if (state === 'listening' && activeRef.current) {
      if (!recRef.current) {
        initRecognition()
      }
    } else {
      stopRecognition()
    }
  }, [state, initRecognition, stopRecognition])

  return { supported, state, error, interimTranscript, start, stop, skipSpeaking, commitAnswerNow }
}
