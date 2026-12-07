/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
        serif: ['"Source Serif 4"', 'Georgia', 'Cambria', 'serif'],
      },
      boxShadow: {
        card: '0 1px 3px rgba(32, 35, 63, 0.06), 0 1px 2px rgba(32, 35, 63, 0.04)',
      },
      colors: {
        canvas: '#F8F7FF',
        ink: '#20233F',
        navy: '#20233F',
        muted: '#5D617D',
        line: '#E2DFF5',
        brand: {
          DEFAULT: '#B9A7F5',
          dark: '#A38CEF',
          soft: '#EDE9FE',
          ink: '#4C36A3',
        },
        sky: {
          DEFAULT: '#A8D8F0',
          soft: '#E7F5FC',
          ink: '#1A5270',
        },
        ok: {
          DEFAULT: '#BCE8D1',
          dark: '#9EDBB9',
          soft: '#E8F7EF',
          ink: '#145338',
        },
        warn: { DEFAULT: '#7A4A00', soft: '#FFEFC2' },
        bad: { DEFAULT: '#A4262C', soft: '#FCE7E8' },
      },
    },
  },
  plugins: [],
};
