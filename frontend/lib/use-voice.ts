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
  interim: string
  final: string
  voicesLoaded: boolean
  voiceEnabled: boolean
  setVoiceEnabled: (v: boolean) => void
  startListening: () => void
  stopListening: () => void
  clearFinal: () => void
  speak: (text: string) => void
  cancelSpeech: () => void
}

function getRecognition(): SpeechRecognitionLike | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as Record<string, unknown>
  const Ctor = (w.SpeechRecognition ?? w.webkitSpeechRecognition) as (new () => SpeechRecognitionLike) | undefined
  return Ctor ? new Ctor() : null
}

const RECOGNITION_SUPPORTED = typeof window !== 'undefined' && !!getRecognition()

export function useVoiceInterview(): UseVoiceResult {
  const [supported] = useState(RECOGNITION_SUPPORTED)
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [final, setFinal] = useState('')
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const [voicesLoaded, setVoicesLoaded] = useState(false)
  const voicesRef = useRef<SpeechSynthesisVoice[]>([])
  const activeRecognitionRef = useRef<SpeechRecognitionLike | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    const load = () => {
      voicesRef.current = window.speechSynthesis.getVoices()
      setVoicesLoaded(true)
    }
    load()
    window.speechSynthesis.addEventListener('voiceschanged', load)
    return () => window.speechSynthesis.removeEventListener('voiceschanged', load)
  }, [])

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

  const speak = useCallback(
    (text: string) => {
      if (!voiceEnabled) return
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
      if (!text?.trim()) return
      window.speechSynthesis.cancel()
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.rate = 1.02
      utterance.pitch = 1.0
      utterance.volume = 1.0
      const voices = voicesRef.current
      const preferred = voices.find((v) => v.lang?.toLowerCase().startsWith('en') && v.name?.toLowerCase().includes('natural')) ?? voices.find((v) => v.lang?.toLowerCase().startsWith('en'))
      if (preferred) utterance.voice = preferred
      window.speechSynthesis.speak(utterance)
    },
    [voiceEnabled]
  )

  const cancelSpeech = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
  }, [])

  return {
    supported,
    listening,
    interim,
    final,
    voicesLoaded,
    voiceEnabled,
    setVoiceEnabled,
    startListening,
    stopListening,
    clearFinal,
    speak,
    cancelSpeech,
  }
}
