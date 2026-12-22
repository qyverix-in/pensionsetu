import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        teal: {
          deep: '#083B3C',
          primary: '#087F78',
          hover: '#066660',
          soft: '#E4F5F1',
        },
        ivory: '#FFFAF0',
        mint: '#A6E4D3',
        accent: {
          orange: '#FFAA6A',
          amber: '#E88B44',
        },
        ink: '#123536',
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
      },
      fontFamily: {
        sans: [
          'Manrope',
          '"Noto Sans Telugu"',
          '"Noto Sans Devanagari"',
          'system-ui',
          '-apple-system',
          'sans-serif',
        ],
      },
      boxShadow: {
        soft: '0 8px 30px -12px rgba(8, 59, 60, 0.14)',
        card: '0 1px 2px rgba(8, 59, 60, 0.05), 0 8px 24px -16px rgba(8, 59, 60, 0.14)',
        elevated: '0 20px 50px -20px rgba(8, 59, 60, 0.25)',
      },
      borderRadius: {
        lg: '0.75rem',
        xl: '1rem',
        '2xl': '1.25rem',
      },
    },
  },
  plugins: [],
};

export default config;
