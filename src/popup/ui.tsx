import { useEffect, useRef, useState, type ReactNode } from 'react';
import { blinkSvg, BLINK_CSS } from '@/companion/art';
import type { Mood } from '@/companion/mood';
import { addMessageListener } from '@/lib/messaging';
import type { Difficulty } from '@/types';

// Small shared pieces of the side panel.

export const DIFF_COLOR: Record<Difficulty, string> = {
  Easy: 'var(--color-easy)',
  Medium: 'var(--color-medium)',
  Hard: 'var(--color-hard)',
};

/** A translucent version of a CSS colour (works with CSS variables). */
export const tint = (color: string, pct: number) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function ensureBlinkCss(): void {
  if (document.getElementById('blink-css')) return;
  const style = document.createElement('style');
  style.id = 'blink-css';
  style.textContent = BLINK_CSS;
  document.head.appendChild(style);
}

interface BlinkProps {
  mood?: Mood;
  /** Rendered size in px. */
  size: number;
  /** No animation: for small repeated avatars. */
  still?: boolean;
  /** Accessible name; omit when Blink is decorative next to text. */
  title?: string;
  className?: string;
}

export function Blink({ mood = 'idle', size, still, title, className = '' }: BlinkProps) {
  useEffect(ensureBlinkCss, []);
  return (
    <span
      className={`inline-block shrink-0 ${still ? 'bk-still' : ''} ${className}`}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: blinkSvg(mood, { title }) }}
    />
  );
}

/** Animates a number towards `value` whenever it changes. Instant under reduced motion. */
export function useCountUp(value: number, ms = 650): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value || prefersReducedMotion()) {
      from.current = value;
      setShown(value);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      const eased = 1 - Math.pow(1 - k, 3);
      const next = start + (value - start) * eased;
      from.current = next;
      setShown(next);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

export function Count({ value, suffix = '' }: { value: number; suffix?: string }) {
  const shown = useCountUp(value);
  return (
    <>
      {Math.round(shown).toLocaleString()}
      {suffix}
    </>
  );
}

/** Bumps whenever stored submissions changed: a sync finished or a verdict came in. */
export function useDataVersion(): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const offSync = addMessageListener('BG_BACKFILL_PROGRESS', (msg) => {
      if (msg.phase === 'done') setVersion((v) => v + 1);
    });
    const offVerdict = addMessageListener('BG_COMPANION_EVENT', (msg) => {
      if (msg.event.type === 'verdict') setVersion((v) => v + 1);
    });
    return () => {
      offSync();
      offVerdict();
    };
  }, []);
  return version;
}

export function EmptyState({
  mood = 'idle',
  title,
  children,
  action,
}: {
  mood?: Mood;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center gap-2 px-8 py-10 h-full min-h-[16rem] rise">
      <Blink mood={mood} size={104} />
      <h2 className="text-base font-extrabold mt-1">{title}</h2>
      {children && <p className="text-sm text-theme-muted max-w-[32ch] leading-relaxed">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Skeleton({ lines = 4 }: { lines?: number }) {
  return (
    <div className="p-4 flex flex-col gap-3" role="status" aria-label="Loading">
      <div className="shimmer h-24" />
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="shimmer h-4" style={{ width: `${88 - i * 14}%` }} />
      ))}
    </div>
  );
}

export function Section({
  title,
  note,
  children,
  index = 0,
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
  index?: number;
}) {
  return (
    <section className="rise flex flex-col gap-2.5" style={{ ['--i' as string]: index }}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="section-title">{title}</h2>
        {note && <span className="text-2xs text-theme-muted text-right">{note}</span>}
      </div>
      {children}
    </section>
  );
}
