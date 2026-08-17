import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './pages/**/*.{ts,tsx}'
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#5B8DEF',
          50: '#F2F6FF',
          100: '#E6EDFF',
          200: '#BFDBFF',
          300: '#99C8FF',
          400: '#73B6FF',
          500: '#5B8DEF'
        },
        accent: '#F6A5C0',
        surface: '#FFFFFF',
        bg: '#F6F9FE'
      },
      boxShadow: {
        'soft-lg': '0 10px 30px rgba(15, 23, 42, 0.08)'
      },
      keyframes: {
        float: {
          '0%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-6px)' },
          '100%': { transform: 'translateY(0px)' }
        },
        fadeInUp: {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' }
        }
      },
      animation: {
        float: 'float 6s ease-in-out infinite',
        fadeInUp: 'fadeInUp 0.6s ease-out both'
      }
    }
  },
  plugins: []
}

export default config
