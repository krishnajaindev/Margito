'use client'

import { useEffect, useRef, useMemo } from 'react'
import { useTheme } from '../../lib/theme'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  opacity: number
  hue: number
  life: number
  maxLife: number
}

export default function FloatingParticles({ count = 40 }: { count?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { theme } = useTheme()
  const dark = theme === 'dark'
  const particlesRef = useRef<Particle[]>([])
  const rafRef = useRef<number>(0)

  const hues = useMemo(() => [240, 260, 180, 160, 280, 320], [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const resize = () => {
      canvas.width = canvas.offsetWidth * window.devicePixelRatio
      canvas.height = canvas.offsetHeight * window.devicePixelRatio
      ctx.scale(window.devicePixelRatio, window.devicePixelRatio)
    }
    resize()
    window.addEventListener('resize', resize)

    const w = () => canvas.offsetWidth
    const h = () => canvas.offsetHeight

    particlesRef.current = Array.from({ length: count }, () => ({
      x: Math.random() * w(),
      y: Math.random() * h(),
      vx: (Math.random() - 0.5) * 0.3,
      vy: -Math.random() * 0.4 - 0.1,
      size: Math.random() * 3 + 1,
      opacity: Math.random() * 0.5 + 0.1,
      hue: hues[Math.floor(Math.random() * hues.length)],
      life: Math.random() * 200,
      maxLife: 200 + Math.random() * 300
    }))

    const animate = () => {
      ctx.clearRect(0, 0, w(), h())

      for (const p of particlesRef.current) {
        p.x += p.vx
        p.y += p.vy
        p.life++

        if (p.life > p.maxLife || p.y < -10 || p.x < -10 || p.x > w() + 10) {
          p.x = Math.random() * w()
          p.y = h() + 10
          p.life = 0
          p.maxLife = 200 + Math.random() * 300
          p.opacity = Math.random() * 0.5 + 0.1
        }

        const lifeRatio = p.life / p.maxLife
        const fadeIn = Math.min(lifeRatio * 5, 1)
        const fadeOut = Math.max(1 - (lifeRatio - 0.7) / 0.3, 0)
        const alpha = p.opacity * fadeIn * (lifeRatio > 0.7 ? fadeOut : 1)

        const baseSat = dark ? 70 : 60
        const baseLight = dark ? 65 : 55

        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
        ctx.fillStyle = `hsla(${p.hue}, ${baseSat}%, ${baseLight}%, ${alpha})`
        ctx.fill()

        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size * 3, 0, Math.PI * 2)
        ctx.fillStyle = `hsla(${p.hue}, ${baseSat}%, ${baseLight}%, ${alpha * 0.15})`
        ctx.fill()
      }

      rafRef.current = requestAnimationFrame(animate)
    }

    animate()

    return () => {
      cancelAnimationFrame(rafRef.current)
      window.removeEventListener('resize', resize)
    }
  }, [count, dark, hues])

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 z-[1] pointer-events-none"
      style={{ width: '100%', height: '100%' }}
      aria-hidden
    />
  )
}
