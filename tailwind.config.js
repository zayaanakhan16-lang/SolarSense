/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          DEFAULT: '#0E1713',
          deep: '#0A120E',
          mid: '#111C17',
        },
        surface: {
          DEFAULT: '#15201B',
          raised: '#1A2620',
          hover: '#1F2D26',
        },
        hairline: {
          DEFAULT: '#26362E',
          bright: '#33473C',
        },
        solar: {
          DEFAULT: '#D4B46A',
          dim: '#A98F52',
          glow: 'rgba(212, 180, 106, 0.14)',
        },
        ink: {
          DEFAULT: '#F0F4F1',
          muted: '#8FA197',
          faint: '#5F7269',
        },
        status: {
          green: '#34D399',
          amber: '#FBBF24',
          red: '#F87171',
          blue: '#60A5FA',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 0 0 rgba(255,255,255,0.03) inset, 0 18px 40px -24px rgba(0,0,0,0.9)',
        float: '0 20px 45px -18px rgba(0,0,0,0.85)',
        gold: '0 0 0 1px rgba(212,180,106,0.45), 0 12px 30px -14px rgba(212,180,106,0.35)',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'scale-in': {
          from: { opacity: '0', transform: 'scale(0.97)' },
          to: { opacity: '1', transform: 'scale(1)' },
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.45' },
        },
      },
      animation: {
        'fade-in': 'fade-in 260ms ease-out both',
        'scale-in': 'scale-in 180ms ease-out both',
        'pulse-soft': 'pulse-soft 2.4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
