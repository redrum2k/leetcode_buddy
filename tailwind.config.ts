import type { Config } from 'tailwindcss';

export default {
  content: ['./src/**/*.{ts,tsx}', './dev/**/*.{ts,tsx,html}'],
  theme: {
    extend: {
      colors: {
        theme: {
          base:          'var(--color-base)',
          surface:       'var(--color-surface)',
          elevated:      'var(--color-elevated)',
          text:          'var(--color-text)',
          muted:         'var(--color-muted)',
          border:        'var(--color-border)',
          // The lantern colour. A fill only: use accent-ink for text and outlines.
          accent:        'var(--color-accent)',
          'accent-ink':  'var(--color-accent-ink)',
          'accent-tint': 'var(--color-accent-tint)',
          'on-accent':   'var(--color-on-accent)',
          good:          'var(--color-good)',
          bad:           'var(--color-bad)',
          warn:          'var(--color-warn)',
        },
      },
      fontFamily: {
        sans: ['"Nunito Variable"', 'Nunito', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        // rem-based so the font size setting scales everything
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],
      },
    },
  },
  plugins: [],
} satisfies Config;
