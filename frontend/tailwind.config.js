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
            950: '#1E110A',
            900: '#2B1A11',
            800: '#3A2316',
            700: '#4E3120',
            600: '#6B4226',
          },
          bronze: {
            DEFAULT: '#9A6B3F',
            light: '#B58454',
            dark: '#7A522E',
          },
          gold: {
            DEFAULT: '#D4A44C',
            light: '#E6C174',
            dark: '#B2842D',
            soft: '#FAF2E0',
          },
          canvas: '#F7F5F0',
          sand: '#E6DDD2',
          muted: '#7C6C5E',
        },
      },
      boxShadow: {
        card: '0 1px 3px 0 rgba(43, 26, 17, 0.06), 0 1px 2px -1px rgba(43, 26, 17, 0.04)',
        elevated: '0 10px 25px -5px rgba(43, 26, 17, 0.08), 0 4px 10px -4px rgba(43, 26, 17, 0.04)',
      },
    },
  },
  plugins: [],
};
