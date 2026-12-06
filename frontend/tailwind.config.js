/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
        serif: ['"IBM Plex Serif"', 'Georgia', 'Cambria', 'serif'],
      },
      colors: {
        canvas: '#EEF1F5',
        ink: '#172033',
        muted: '#58627A',
        line: '#D3D9E3',
        brand: { DEFAULT: '#2B4FA8', dark: '#1F3C84', soft: '#E6ECF9' },
        ok: { DEFAULT: '#0B6E5B', soft: '#E0F3ED' },
        warn: { DEFAULT: '#7A4A00', soft: '#FFEFC2' },
        bad: { DEFAULT: '#A4262C', soft: '#FCE7E8' },
      },
    },
  },
  plugins: [],
};
