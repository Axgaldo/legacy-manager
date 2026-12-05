/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      screens: {
        // Tablets en vertical y móviles usan el layout compacto; a partir de
        // 1024 px en horizontal se comporta como escritorio.
        desktop: { raw: '(orientation: landscape) and (min-width: 1024px)' },
        wide: '1600px',
      },
      colors: {
        // Brand palette — can be customised later
        primary: {
          50:  '#f0f4ff',
          100: '#e0eaff',
          500: '#3b6bdf',
          600: '#2d55c7',
          700: '#2244aa',
          900: '#152a6b',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
