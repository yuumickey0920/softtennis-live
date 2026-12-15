import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#2451a2', dark: '#1b3d7c', light: '#e8eefb' },
        accent: '#d6245f',
      },
    },
  },
  plugins: [],
};
export default config;
