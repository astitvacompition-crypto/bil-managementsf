/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          navy: '#101827',
          navy2: '#1B263B',
          orange: '#FF8A32',
          orangeDark: '#E9771F',
          bg: '#F3F5F9',
          green: '#16A36A',
          red: '#E5484D',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'Roboto', 'Arial', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(16, 24, 39, 0.06), 0 1px 3px rgba(16, 24, 39, 0.08)',
        pop: '0 18px 40px rgba(16, 24, 39, 0.22)',
      },
    },
  },
  plugins: [],
}
