'use client'

import { useTheme } from '../../lib/theme'
import { useMounted } from '../../lib/use-mounted'

export default function AuroraBackground() {
  const { theme } = useTheme()
  const mounted = useMounted()
  const dark = mounted ? theme === 'dark' : true

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div className="bg-grid absolute inset-0" />
      <div
        className="animate-aurora absolute -top-[18%] -left-[10%] h-[560px] w-[560px] rounded-full blur-[120px]"
        style={{
          opacity: dark ? 0.65 : 0.45,
          background: dark
            ? 'radial-gradient(circle at center, rgba(99,102,241,0.5) 0%, rgba(79,70,229,0.15) 45%, transparent 70%)'
            : 'radial-gradient(circle at center, rgba(99,102,241,0.3) 0%, rgba(79,70,229,0.08) 45%, transparent 70%)'
        }}
      />
      <div
        className="animate-aurora absolute top-[10%] right-[-8%] h-[500px] w-[500px] rounded-full blur-[120px]"
        style={{
          opacity: dark ? 0.55 : 0.4,
          animationDelay: '-6s',
          background: dark
            ? 'radial-gradient(circle at center, rgba(34,211,238,0.35) 0%, rgba(34,211,238,0.1) 45%, transparent 70%)'
            : 'radial-gradient(circle at center, rgba(34,211,238,0.22) 0%, rgba(34,211,238,0.06) 45%, transparent 70%)'
        }}
      />
      <div
        className="animate-aurora absolute bottom-[-22%] left-[22%] h-[620px] w-[620px] rounded-full blur-[130px]"
        style={{
          opacity: dark ? 0.5 : 0.35,
          animationDelay: '-12s',
          background: dark
            ? 'radial-gradient(circle at center, rgba(52,211,153,0.28) 0%, rgba(52,211,153,0.08) 45%, transparent 70%)'
            : 'radial-gradient(circle at center, rgba(52,211,153,0.18) 0%, rgba(52,211,153,0.04) 45%, transparent 70%)'
        }}
      />
      <div
        className="animate-pulse-glow absolute top-[40%] left-[45%] h-[420px] w-[420px] rounded-full blur-[110px]"
        style={{
          opacity: dark ? 0.45 : 0.3,
          background: dark
            ? 'radial-gradient(circle at center, rgba(196,181,253,0.28) 0%, transparent 65%)'
            : 'radial-gradient(circle at center, rgba(196,181,253,0.18) 0%, transparent 65%)'
        }}
      />
      <div
        className="absolute inset-0"
        style={{
          background: dark
            ? 'linear-gradient(to bottom, transparent 0%, transparent 70%, rgba(12,10,9,0.9) 100%)'
            : 'linear-gradient(to bottom, transparent 0%, transparent 70%, rgba(245,240,235,0.7) 100%)'
        }}
      />
    </div>
  )
}
