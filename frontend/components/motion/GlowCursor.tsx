'use client'

import { useEffect, useRef } from 'react'
import { useTheme } from '../../lib/theme'
import { useMounted } from '../../lib/use-mounted'

interface Trail {
  x: number
  y: number
  life: number
  maxLife: number
  size: number
}

export default function GlowCursor() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { theme } = useTheme()
  const mounted = useMounted()
  const dark = mounted ? theme === 'dark' : true
  const trailRef = useRef<Trail[]>([])
  const mouseRef = useRef({ x: 0, y: 0 })
  const rafRef = useRef<number>(0)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const resize = () => {
      canvas.width = window.innerWidth * window.devicePixelRatio
      canvas.height = window.innerHeight * window.devicePixelRatio
      ctx.scale(window.devicePixelRatio, window.devicePixelRatio)
    }
    resize()
    window.addEventListener('resize', resize)

    const onMouse = (e: MouseEvent) => {
      mouseRef.current = { x: e.clientX, y: e.clientY }
      trailRef.current.push({
        x: e.clientX,
        y: e.clientY,
        life: 0,
        maxLife: 40,
        size: 80
      })
      if (trailRef.current.length > 5) {
        trailRef.current.shift()
      }
    }
    window.addEventListener('mousemove', onMouse, { passive: true })

    const animate = () => {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight)

      for (let i = trailRef.current.length - 1; i >= 0; i--) {
        const t = trailRef.current[i]
        t.life++
        if (t.life >= t.maxLife) {
          trailRef.current.splice(i, 1)
          continue
        }
        const progress = t.life / t.maxLife
        const alpha = (1 - progress) * (dark ? 0.05 : 0.035)
        const size = t.size * (1 - progress * 0.3)

        const gradient = ctx.createRadialGradient(t.x, t.y, 0, t.x, t.y, size)
        gradient.addColorStop(0, `rgba(99, 102, 241, ${alpha})`)
        gradient.addColorStop(0.4, `rgba(139, 92, 246, ${alpha * 0.6})`)
        gradient.addColorStop(1, 'rgba(99, 102, 241, 0)')

        ctx.beginPath()
        ctx.arc(t.x, t.y, size, 0, Math.PI * 2)
        ctx.fillStyle = gradient
        ctx.fill()
      }

      rafRef.current = requestAnimationFrame(animate)
    }
    animate()

    return () => {
      cancelAnimationFrame(rafRef.current)
      window.removeEventListener('resize', resize)
      window.removeEventListener('mousemove', onMouse)
    }
  }, [dark])

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 z-[60] pointer-events-none"
      style={{ width: '100vw', height: '100vh' }}
      aria-hidden
    />
  )
}
