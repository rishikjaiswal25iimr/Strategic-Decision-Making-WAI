/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Archivo Variable"', 'Archivo', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      colors: {
        ink: { DEFAULT: '#13203A', 2: '#3B4A63', 3: '#6A778C' },
        paper: { DEFAULT: '#EEF2F6', 2: '#E3E9F0', panel: '#FFFFFF' },
        night: { DEFAULT: '#0D1626', 2: '#142036', 3: '#1C2A44' },
        warn: '#B7791F',
        bad: '#B42318',
        good: '#13795B',
        ev: { 50: '#E8F6FA', 100: '#CDEDF5', 200: '#9BDAEA', 400: '#3DB6D4', 500: '#0A8FB0', 600: '#08789A', 700: '#075F7A', 900: '#0A3646' },
        sc: { 50: '#E7F6F0', 100: '#C9ECDD', 200: '#94D8BC', 400: '#3DB58A', 500: '#0E8A63', 600: '#0B7454', 700: '#095C43', 900: '#073627' },
        cc: { 50: '#F1ECFC', 100: '#E1D6F9', 200: '#C3AEF2', 400: '#9575E3', 500: '#6A3FD0', 600: '#5932B5', 700: '#47288F', 900: '#2A1756' },
      },
      opacity: { 12: '0.12', 45: '0.45' },
      boxShadow: { lift: '0 8px 24px -12px rgba(19,32,58,0.35)' },
    },
  },
  plugins: [],
};
