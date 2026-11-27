/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#fdf8f3',
          100: '#faeee0',
          200: '#f4d9be',
          500: '#b4692c',
          600: '#94521f',
          700: '#773f19',
          900: '#3f200e'
        }
      }
    }
  },
  plugins: []
};
