'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  onresult: ((event: unknown) => void) | null
  onend: (() => void) | null
  onerror: ((event: { error?: string }) => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

interface UseVoiceResult {
  supported: boolean
  listening: boolean
  speaking: boolean
  interim: string
  final: string
  voicesLoaded: boolean
  voiceEnabled: boolean
  setVoiceEnabled: (v: boolean) => void
  startListening: () => void
  stopListening: () => void
  clearFinal: () => void
  unlockSpeech: () => void
  speak: (text: string, onEnd?: () => void) => void
  cancelSpeech: () => void
}

function getRecognition(): SpeechRecognitionLike | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as Record<string, unknown>
  const Ctor = (w.SpeechRecognition ?? w.webkitSpeechRecognition) as (new () => SpeechRecognitionLike) | undefined
  return Ctor ? new Ctor() : null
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
    en.find((v) => /natural|neural|aria|jenny|emma|google us english|samantha/i.test(v.name)) ??
    en.find((v) => v.lang.toLowerCase() === 'en-us') ??
    en[0]
  )
}

const RECOGNITION_SUPPORTED = typeof window !== 'undefined' && !!getRecognition()

export function useVoiceInterview(): UseVoiceResult {
  const [supported] = useState(RECOGNITION_SUPPORTED)
  const [listening, setListening] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [interim, setInterim] = useState('')
  const [final, setFinal] = useState('')
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const [voicesLoaded, setVoicesLoaded] = useState(false)
  const voicesRef = useRef<SpeechSynthesisVoice[]>([])
  const activeRecognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const speechTokenRef = useRef(0)
  const keepAliveRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearSpeechTimers = useCallback(() => {
    if (keepAliveRef.current) {
      clearInterval(keepAliveRef.current)
      keepAliveRef.current = null
    }
    if (fallbackTimerRef.current) {
      clearTimeout(fallbackTimerRef.current)
      fallbackTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    const load = () => {
      voicesRef.current = window.speechSynthesis.getVoices()
      setVoicesLoaded(true)
    }
    load()
    window.speechSynthesis.addEventListener('voiceschanged', load)
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', load)
      clearSpeechTimers()
      try {
        window.speechSynthesis.cancel()
      } catch {
        /* no-op */
      }
    }
  }, [clearSpeechTimers])

  const startListening = useCallback(() => {
    const rec = getRecognition()
    if (!rec) return
    if (listening) return
    activeRecognitionRef.current = rec
    setFinal('')
    setInterim('')
    setListening(true)

    rec.lang = 'en-US'
    rec.interimResults = true
    rec.continuous = false
    rec.maxAlternatives = 1

    let settledFinal = ''
    rec.onresult = (evt: unknown) => {
      const e = evt as { results?: { length: number; [i: number]: { isFinal: boolean; [j: number]: { transcript: string } } } }
      if (!e.results || !e.results.length) return
      let pending = ''
      for (let i = 0; i < e.results.length; i++) {
        const chunk = e.results[i]
        const transcript = chunk[0]?.transcript ?? ''
        if (chunk.isFinal) settledFinal += transcript
        else pending += transcript
      }
      if (settledFinal) setFinal(settledFinal)
      setInterim(pending)
    }
    rec.onend = () => {
      setListening(false)
      setInterim('')
      if (settledFinal.trim()) setFinal(settledFinal.trim())
    }
    rec.onerror = (e) => {
      if (e?.error === 'not-allowed' || e?.error === 'service-not-allowed') {
        setListening(false)
        setInterim('')
      }
    }
    try {
      rec.start()
    } catch {
      setListening(false)
    }
  }, [listening])

  const stopListening = useCallback(() => {
    const rec = activeRecognitionRef.current
    if (!rec) return
    try {
      rec.stop()
    } catch {
      /* no-op */
    }
  }, [])

  const clearFinal = useCallback(() => {
    setFinal('')
    setInterim('')
  }, [])

  const cancelSpeech = useCallback(() => {
    speechTokenRef.current += 1
    clearSpeechTimers()
    setSpeaking(false)
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel()
      } catch {
        /* no-op */
      }
    }
  }, [clearSpeechTimers])

  /** Must be called inside a user click gesture so Chrome/Edge allow TTS autoplay. */
  const unlockSpeech = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    try {
      const u = new SpeechSynthesisUtterance('')
      u.volume = 0
      window.speechSynthesis.speak(u)
      window.speechSynthesis.cancel()
    } catch {
      /* no-op */
    }
  }, [])

  const speak = useCallback(
    (text: string, onEnd?: () => void) => {
      if (!voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        onEnd?.()
        return
      }
      const sentences = splitIntoSentences(text)
      if (!sentences.length) {
        onEnd?.()
        return
      }

      const token = ++speechTokenRef.current
      clearSpeechTimers()
      try {
        window.speechSynthesis.cancel()
      } catch {
        /* no-op */
      }

      const voices = voicesRef.current.length ? voicesRef.current : window.speechSynthesis.getVoices()
      const preferred = pickBestEnglishVoice(voices)

      setSpeaking(true)

      // Chrome bug workaround: long speechSynthesis queues can stall unless resumed periodically.
      keepAliveRef.current = setInterval(() => {
        if (speechTokenRef.current !== token) return
        try {
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume()
          }
        } catch {
          /* no-op */
        }
      }, 4000)

      let finished = false
      const finish = () => {
        if (finished || speechTokenRef.current !== token) return
        finished = true
        clearSpeechTimers()
        setSpeaking(false)
        onEnd?.()
      }

      const speakIndex = (idx: number) => {
        if (speechTokenRef.current !== token) return
        if (idx >= sentences.length) {
          finish()
          return
        }
        const sentence = sentences[idx]
        const utterance = new SpeechSynthesisUtterance(sentence)
        utterance.lang = preferred?.lang || 'en-US'
        utterance.rate = 1.0
        utterance.pitch = 1.0
        utterance.volume = 1.0
        if (preferred) utterance.voice = preferred

        // Safety timeout per sentence in case browser never fires onend
        const estMs = Math.max(6000, sentence.length * 110)
        if (fallbackTimerRef.current) clearTimeout(fallbackTimerRef.current)
        fallbackTimerRef.current = setTimeout(() => {
          if (speechTokenRef.current === token && !window.speechSynthesis.speaking) {
            speakIndex(idx + 1)
          }
        }, estMs)

        utterance.onend = () => {
          if (speechTokenRef.current !== token) return
          if (fallbackTimerRef.current) clearTimeout(fallbackTimerRef.current)
          speakIndex(idx + 1)
        }
        utterance.onerror = () => {
          if (speechTokenRef.current !== token) return
          if (fallbackTimerRef.current) clearTimeout(fallbackTimerRef.current)
          speakIndex(idx + 1)
        }

        try {
          window.speechSynthesis.speak(utterance)
        } catch {
          finish()
        }
      }

      speakIndex(0)
    },
    [voiceEnabled, clearSpeechTimers]
  )

  return {
    supported,
    listening,
    speaking,
    interim,
    final,
    voicesLoaded,
    voiceEnabled,
    setVoiceEnabled,
    startListening,
    stopListening,
    clearFinal,
    unlockSpeech,
    speak,
    cancelSpeech,
  }
}
