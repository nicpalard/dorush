import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Backgrounds — deep navy / indigo (dérivé du fond du site SpeedRush)
        ink: {
          950: '#0a0820',
          900: '#10102c',
          800: '#181640',
          700: '#221f55',
          600: '#2d2970',
          500: '#3a2f8a',
          400: '#4a3cb0',
        },
        // Accent primaire — mint/aqua (CTA type "PRÉINSCRIPTION")
        gold: {
          50:  '#e6fff4',
          100: '#b9ffe0',
          200: '#8df5cb',
          300: '#5cecb3',
          400: '#2be3b8',
          500: '#18c89a',
          600: '#10a37e',
          700: '#0a7f62',
          800: '#065a45',
          900: '#033528',
        },
        // Accent secondaire — magenta/rose (badges, pills timeline)
        blood: {
          300: '#f5a4f6',
          400: '#e76be8',
          500: '#d147d9',
          600: '#b637bf',
          700: '#8e2598',
          800: '#621869',
          900: '#3b0d42',
        },
        // Violet / mauve — tons secondaires décoratifs
        arcane: {
          300: '#b7a8e0',
          400: '#9987d1',
          500: '#7a65c0',
          600: '#5b45a3',
          700: '#422f82',
        },
        // Vert positif (conservé pour les bonus items)
        moss: {
          300: '#c2f58a',
          400: '#8fbf4a',
          500: '#6fa02d',
          600: '#507a1c',
        },
        // Or chaud — titres de cards récompenses (NIVEAU 50 ET +, etc.)
        amber: {
          300: '#ffe08a',
          400: '#ffd15c',
          500: '#f5c542',
          600: '#d9a21a',
          700: '#a67a12',
        },
        // Rouge erreur (criterions failed, suppressions, alertes danger).
        // Distinct du `blood` (= magenta accent) pour ne pas confondre.
        rouge: {
          300: '#fca5a5',
          400: '#f87171',
          500: '#ef4444',
          600: '#dc2626',
          700: '#b91c1c',
          800: '#991b1b',
          900: '#7f1d1d',
        },
      },
      fontFamily: {
        display: ['"Sora"', '"Outfit"', 'ui-sans-serif', 'system-ui'],
        body: ['"Inter"', 'ui-sans-serif', 'system-ui'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 22px rgba(43, 227, 184, 0.45)',
        'glow-blood': '0 0 22px rgba(209, 71, 217, 0.45)',
        'glow-amber': '0 0 18px rgba(245, 197, 66, 0.35)',
        'inset-gold': 'inset 0 0 0 1px rgba(43, 227, 184, 0.25)',
        panel: '0 10px 30px -10px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(122, 101, 192, 0.18) inset',
      },
      backgroundImage: {
        // Aurora boréale — signature visuelle du site event
        'aurora': 'linear-gradient(90deg, rgba(43,227,184,0.5), rgba(76,196,240,0.45), rgba(209,71,217,0.5))',
        'aurora-band':
          'linear-gradient(180deg, transparent 0%, rgba(43,227,184,0.35) 40%, rgba(209,71,217,0.35) 100%)',
        'gold-sheen':
          'linear-gradient(135deg, #2be3b8 0%, #9987d1 50%, #d147d9 100%)',
        'panel-sheen':
          'linear-gradient(180deg, rgba(74,60,176,0.35) 0%, rgba(24,22,64,0.35) 100%)',
        // Card hero saturée magenta-purple (façon cashprize)
        'hero-violet':
          'linear-gradient(135deg, #9332b7 0%, #b24ed8 50%, #8a2aa3 100%)',
        // Rayures diagonales subtiles sur fond violet
        'diag-stripes':
          'repeating-linear-gradient(135deg, rgba(255,255,255,0.04) 0 2px, transparent 2px 14px)',
      },
      keyframes: {
        'glow-pulse': {
          '0%, 100%': { boxShadow: '0 0 14px rgba(43,227,184,0.3)' },
          '50%': { boxShadow: '0 0 26px rgba(43,227,184,0.6)' },
        },
        'fade-in-up': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'pop-in': {
          '0%':   { opacity: '0', transform: 'scale(0.55) translateX(-10px)' },
          '60%':  { opacity: '1', transform: 'scale(1.08) translateX(0)' },
          '100%': { opacity: '1', transform: 'scale(1) translateX(0)' },
        },
        'aurora-shift': {
          '0%, 100%': { backgroundPosition: '0% 50%' },
          '50%': { backgroundPosition: '100% 50%' },
        },
      },
      animation: {
        'glow-pulse': 'glow-pulse 2.6s ease-in-out infinite',
        'fade-in-up': 'fade-in-up 200ms ease-out',
        'pop-in': 'pop-in 260ms cubic-bezier(0.34, 1.56, 0.64, 1) both',
        'aurora-shift': 'aurora-shift 12s ease-in-out infinite',
      },
    },
  },
  plugins: [],
} satisfies Config
