import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Qyverix "paper and ink" family palette. The old token names are kept so every
        // screen picks the new look up at once; see docs/DESIGN.md for what each one means.
        paper: { DEFAULT: '#F1EEE6', 2: '#E9E5DA', sheet: '#FBFAF6' },
        verm: { DEFAULT: '#E2452A', ink: '#B8301A' },
        mute: '#5F5A51',
        faint: '#8D877C',
        doc: {
          form: '#F4D9D3', 'form-ink': '#A13A2B',
          passbook: '#D5E0F0', 'passbook-ink': '#2F4F8A',
          pran: '#D9E2D3', 'pran-ink': '#3F6A45',
          photo: '#ECDFF0', 'photo-ink': '#6E3A7A',
          note: '#F3E3A3', 'note-ink': '#8A6410',
        },
        teal: {
          deep: '#121110', // ink: headings, primary buttons
          primary: '#2B2925', // ink-3: icons, toggles, progress
          hover: '#000000',
          soft: '#E9E5DA', // paper-2: quiet highlight backgrounds
        },
        ivory: '#F1EEE6',
        mint: '#D6D1C5', // rules on paper; light text on ink in dark mode
        accent: {
          orange: '#E2452A', // vermilion: focus, the brand dot
          amber: '#B8301A',
        },
        ink: '#121110',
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
          '"Geist Sans"',
          '"Noto Sans Telugu"',
          '"Noto Sans Devanagari"',
          'system-ui',
          '-apple-system',
          '"Segoe UI"',
          'sans-serif',
        ],
        mono: ['"Geist Mono"', '"Noto Sans Telugu"', '"Noto Sans Devanagari"', 'ui-monospace', 'Consolas', 'monospace'],
      },
      fontWeight: {
        // Geist headlines sit at 600; 800 looks heavy-handed in this family.
        extrabold: '600',
      },
      boxShadow: {
        soft: '0 1px 0 rgba(18, 17, 16, 0.04)',
        card: '0 1px 0 rgba(18, 17, 16, 0.03)',
        elevated: '0 18px 40px -22px rgba(18, 17, 16, 0.35)',
        paper: '0 1px 1px rgba(18, 17, 16, 0.06), 0 22px 34px -22px rgba(18, 17, 16, 0.38)',
      },
      borderRadius: {
        lg: '5px',
        xl: '6px',
        '2xl': '8px',
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(.16,1,.3,1)',
      },
    },
  },
  plugins: [],
};

export default config;
