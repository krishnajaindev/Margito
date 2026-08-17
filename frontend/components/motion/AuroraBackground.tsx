'use client'

export default function AuroraBackground() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div className="bg-grid absolute inset-0" />
      <div
        className="animate-aurora absolute -top-[18%] -left-[10%] h-[560px] w-[560px] rounded-full opacity-60 blur-[120px]"
        style={{
          background:
            'radial-gradient(circle at center, rgba(99,102,241,0.4) 0%, rgba(79,70,229,0.12) 45%, transparent 70%)'
        }}
      />
      <div
        className="animate-aurora absolute top-[10%] right-[-8%] h-[500px] w-[500px] rounded-full opacity-50 blur-[120px]"
        style={{
          background:
            'radial-gradient(circle at center, rgba(34,211,238,0.28) 0%, rgba(34,211,238,0.08) 45%, transparent 70%)',
          animationDelay: '-6s'
        }}
      />
      <div
        className="animate-aurora absolute bottom-[-22%] left-[22%] h-[620px] w-[620px] rounded-full opacity-45 blur-[130px]"
        style={{
          background:
            'radial-gradient(circle at center, rgba(52,211,153,0.22) 0%, rgba(52,211,153,0.06) 45%, transparent 70%)',
          animationDelay: '-12s'
        }}
      />
      <div
        className="animate-pulse-glow absolute top-[40%] left-[45%] h-[420px] w-[420px] rounded-full opacity-40 blur-[110px]"
        style={{
          background:
            'radial-gradient(circle at center, rgba(196,181,253,0.22) 0%, transparent 65%)'
        }}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-ink-950/80" />
    </div>
  )
}
