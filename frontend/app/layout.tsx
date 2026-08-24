import type { Metadata } from 'next'
import { Inter, Plus_Jakarta_Sans } from 'next/font/google'
import './globals.css'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import AuroraBackground from '../components/motion/AuroraBackground'
import GlowCursor from '../components/motion/GlowCursor'
import { AuthProvider } from '../lib/auth'
import { ThemeProvider } from '../lib/theme'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter'
})

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-jakarta'
})

export const metadata: Metadata = {
  title: {
    default: 'Margito — Your AI Career Copilot',
    template: '%s · Margito'
  },
  description:
    'AI-powered career guidance, skill analysis, learning roadmaps, resume intelligence and interview readiness — all in one seamless journey.',
  keywords: ['career guidance', 'AI mentor', 'interview practice', 'skill analysis', 'learning roadmap'],
  icons: {
    icon: '/icon.png'
  }
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.variable} ${jakarta.variable} min-h-screen antialiased`}>
        <ThemeProvider>
          <AuroraBackground />
          <GlowCursor />
          <AuthProvider>
            <div className="relative z-10 flex min-h-screen flex-col">
              <Navbar />
              <main className="flex-1">{children}</main>
              <Footer />
            </div>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
