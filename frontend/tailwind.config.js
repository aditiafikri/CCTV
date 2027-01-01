/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Inter"', 'system-ui', 'sans-serif'],
      },
      colors: {
        tam: {
          brown: {
            950: '#071222',
            900: '#0D1E36',
            800: '#142D50',
            700: '#1D4273',
            600: '#285997',
          },
          bronze: {
            DEFAULT: '#2563EB',
            light: '#3B82F6',
            dark: '#1D4ED8',
          },
          gold: {
            DEFAULT: '#0EA5E9',
            light: '#7DD3FC',
            dark: '#0284C7',
            soft: '#E0F2FE',
          },
          canvas: '#EEF3F9',
          sand: '#D5E0EE',
          muted: '#64748B',
        },
      },
      boxShadow: {
        card: '0 1px 3px 0 rgba(13, 30, 54, 0.06), 0 1px 2px -1px rgba(13, 30, 54, 0.04)',
        elevated: '0 12px 28px -6px rgba(13, 30, 54, 0.12), 0 4px 12px -4px rgba(13, 30, 54, 0.06)',
      },
    },
  },
  plugins: [],
};
