import defaultTheme from 'tailwindcss/defaultTheme'

/** @type {import('tailwindcss').Config} */

export default {
  content: ['./src/**/*.{mjs,js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Neutral scale tinted towards the brand indigo (#4f46e5, the app
        // icon). The chrome stays neutral so the only strong colours on a
        // page are the participants' own colours.
        gray: {
          50: '#f7f7fa',
          100: '#eeeff4',
          200: '#e1e2ea',
          300: '#cbcdd9',
          400: '#9c9fb3',
          500: '#6f7289',
          600: '#52556b',
          700: '#33364a',
          800: '#1e2030',
          850: '#181a27',
          900: '#13141f',
          950: '#0b0c14'
        }
      },
      fontFamily: {
        sans: ['"Figtree Variable"', ...defaultTheme.fontFamily.sans],
        display: [
          '"Bricolage Grotesque Variable"',
          ...defaultTheme.fontFamily.sans
        ]
      },
      screens: {
        // Viewports tall enough to give the challenge table its own scroll area
        tall: { raw: '(min-height: 480px)' }
      },
      keyframes: {
        'stamp-pop': {
          '0%': { transform: 'scale(0.6)' },
          '60%': { transform: 'scale(1.15)' },
          '100%': { transform: 'scale(1)' }
        }
      },
      animation: {
        'stamp-pop': 'stamp-pop 0.25s ease-out'
      }
    }
  },
  plugins: []
}
