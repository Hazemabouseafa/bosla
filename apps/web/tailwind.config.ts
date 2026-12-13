import type { Config } from 'tailwindcss';
import animatePlugin from 'tailwindcss-animate';

const config: Config = {
  darkMode: ['selector', '[data-bosla-dash-theme="dark"]'],
  content: [
    './src/**/*.{ts,tsx,js,jsx,mdx}',
    '../../packages/ui/src/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'var(--bosla-pub-font-body)',
          'var(--font-plus-jakarta)',
          'var(--font-ibm-arabic)',
          'IBM Plex Sans Arabic',
          'system-ui',
          'sans-serif',
        ],
      },
      colors: {
        bosla: {
          bg: 'rgb(var(--bosla-rgb-void) / <alpha-value>)',
          void: 'rgb(var(--bosla-rgb-void) / <alpha-value>)',
          card: 'rgb(var(--bosla-rgb-surface) / <alpha-value>)',
          surface: 'rgb(var(--bosla-rgb-surface) / <alpha-value>)',
          surfaceHover: 'rgb(var(--bosla-rgb-surface-hover) / <alpha-value>)',
          ink: 'rgb(var(--bosla-rgb-ink) / <alpha-value>)',
          muted: 'rgb(var(--bosla-rgb-muted) / <alpha-value>)',
          line: 'rgb(var(--bosla-rgb-line) / <alpha-value>)',
          borderActive: 'rgb(var(--bosla-rgb-border-active) / <alpha-value>)',
          primary: 'rgb(var(--bosla-rgb-primary) / <alpha-value>)',
          primaryHover: 'rgb(var(--bosla-rgb-primary-hover) / <alpha-value>)',
          controlBorder: 'rgb(var(--bosla-rgb-control-border) / <alpha-value>)',
          onSuccess: 'rgb(var(--bosla-rgb-on-success) / <alpha-value>)',
          secondary: 'rgb(var(--bosla-rgb-surface) / <alpha-value>)',
          secondaryInk: 'rgb(var(--bosla-rgb-ink) / <alpha-value>)',
          ctaInk: 'rgb(var(--bosla-rgb-cta-ink) / <alpha-value>)',
          tealText: 'rgb(var(--bosla-rgb-teal-text) / <alpha-value>)',
          soft: 'rgb(var(--bosla-rgb-surface-hover) / <alpha-value>)',
          navy: 'rgb(var(--bosla-rgb-deep) / <alpha-value>)',
          deep: 'rgb(var(--bosla-rgb-deep) / <alpha-value>)',
          abyss: 'rgb(var(--bosla-rgb-canvas) / <alpha-value>)',
          sapphire: 'rgb(var(--bosla-rgb-surface-hover) / <alpha-value>)',
          cobalt: 'rgb(var(--bosla-rgb-surface-hover) / <alpha-value>)',
          cyan: 'rgb(var(--bosla-rgb-border-active) / <alpha-value>)',
          sky: 'rgb(var(--bosla-rgb-sky) / <alpha-value>)',
          ice: 'rgb(var(--bosla-rgb-surface-hover) / <alpha-value>)',
          purple: 'rgb(var(--bosla-rgb-purple) / <alpha-value>)',
          success: 'rgb(var(--bosla-rgb-success) / <alpha-value>)',
          amber: 'rgb(var(--bosla-rgb-warning) / <alpha-value>)',
          warning: 'rgb(var(--bosla-rgb-warning) / <alpha-value>)',
          danger: 'rgb(var(--bosla-rgb-danger) / <alpha-value>)',
        },
      },
      boxShadow: {
        'blue-soft': '0 1px 2px rgba(7, 13, 43, 0.25)',
        'blue-card': '0 10px 28px -12px rgba(7, 13, 43, 0.35)',
      },
      backgroundImage: {
        'bosla-mesh':
          'linear-gradient(180deg, rgb(var(--bosla-rgb-void)) 0%, rgb(var(--bosla-rgb-deep)) 100%)',
        'bosla-aurora':
          'linear-gradient(180deg, rgb(var(--bosla-rgb-deep)) 0%, rgb(var(--bosla-rgb-void)) 100%)',
      },
      borderRadius: {
        '2xl': '1rem',
        '3xl': '1.25rem',
        '4xl': '1.5rem',
      },
      transitionTimingFunction: {
        crisp: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [animatePlugin],
};

export default config;
