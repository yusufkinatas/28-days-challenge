/** @type {import('tailwindcss').Config} */

export default {
  content: ['./src/**/*.{mjs,js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      screens: {
        // Viewports tall enough to give the challenge table its own scroll area
        tall: { raw: '(min-height: 480px)' }
      }
    }
  },
  plugins: []
}
