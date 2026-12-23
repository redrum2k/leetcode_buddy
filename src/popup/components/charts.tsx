import type { CalendarDay, CountEntry, SolvedPoint, PracticeTimes, AttemptStats } from '@/lib/stats/activity';
import { tint } from '../ui';

// Small, dependency-free charts. All sizes are relative so they follow the font-size setting.

const LIT = 'var(--color-lit)';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const css = (vars: Record<string, string | number | undefined>) => vars as React.CSSProperties;

function cellColor(n: number): string {
  if (n === 0) return 'var(--color-elevated)';
  if (n === 1) return tint(LIT, 38);
  if (n <= 3) return tint(LIT, 62);
  if (n <= 6) return tint(LIT, 82);
  return LIT;
}

/** Activity calendar: one column per week (Monday on top), newest on the right. */
export function Calendar({ days }: { days: CalendarDay[] }) {
  const weeks = Math.ceil(days.length / 7);
  const active = days.filter((d) => d.submissions > 0).length;
  const monthAt = (w: number) => {
    const d = days[w * 7];
    if (!d) return '';
    const prev = w > 0 ? days[(w - 1) * 7] : null;
    const m = Number(d.date.slice(5, 7));
    // Label a month on its first column; skip a first column that is only the tail of a month.
    if (!prev) return Number(d.date.slice(8)) <= 7 ? MONTHS[m - 1] : '';
    return Number(prev.date.slice(5, 7)) !== m ? MONTHS[m - 1] : '';
  };
  const today = days[days.length - 1]?.date;
  return (
    <div role="img" aria-label={`Activity over the last ${weeks} weeks: ${active} days with a submission.`}>
      <div className="grid gap-[3px] mb-1 text-2xs text-theme-muted" style={{ gridTemplateColumns: `repeat(${weeks}, 1fr)` }} aria-hidden="true">
        {Array.from({ length: weeks }, (_, w) => (
          <span key={w} className="h-4 overflow-visible whitespace-nowrap">{monthAt(w)}</span>
        ))}
      </div>
      <div
        className="grid grid-rows-7 grid-flow-col gap-[3px]"
        style={{ gridTemplateColumns: `repeat(${weeks}, 1fr)` }}
        aria-hidden="true"
      >
        {days.map((d, i) => (
          <div
            key={d.date}
            className="cell-in aspect-square rounded-[3px]"
            style={css({
              '--i': Math.floor(i / 7),
              background: cellColor(d.submissions),
              outline: d.date === today ? '1.5px solid var(--color-text)' : undefined,
              outlineOffset: 1,
            })}
            title={`${MONTHS[Number(d.date.slice(5, 7)) - 1]} ${Number(d.date.slice(8))}: ${
              d.submissions === 0
                ? 'no submissions'
                : `${d.submissions} submission${d.submissions === 1 ? '' : 's'}, ${d.accepted} accepted`
            }`}
          />
        ))}
      </div>
    </div>
  );
}

/** One horizontal bar split into parts, with a legend underneath. */
export function StackBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  return (
    <div>
      <div className="flex h-2.5 rounded-full overflow-hidden bg-theme-elevated grow-x" aria-hidden="true">
        {parts.map((p) => (
          <div key={p.label} style={{ width: `${total ? (p.value / total) * 100 : 0}%`, background: p.color }} />
        ))}
      </div>
      <dl className="flex justify-between mt-2 text-sm">
        {parts.map((p) => (
          <div key={p.label} className="flex items-baseline gap-1.5">
            <span className="w-2 h-2 rounded-full self-center" style={{ background: p.color }} aria-hidden="true" />
            <dt className="text-theme-muted">{p.label}</dt>
            <dd className="font-bold m-0">{p.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Labelled horizontal bars for a ranked breakdown. */
export function BarList<K extends string>({
  entries,
  colorOf,
  labelOf,
}: {
  entries: CountEntry<K>[];
  colorOf?: (key: K) => string;
  labelOf?: (key: K) => string;
}) {
  const max = Math.max(1, ...entries.map((e) => e.count));
  return (
    <ul className="flex flex-col gap-1.5 m-0 p-0 list-none">
      {entries.map((e, i) => (
        <li key={e.key} className="grid grid-cols-[minmax(0,9.5rem)_1fr_auto] items-center gap-2.5 text-sm">
          <span className="truncate text-theme-muted">{labelOf ? labelOf(e.key) : e.key}</span>
          <span className="h-2 rounded-full bg-theme-elevated overflow-hidden" aria-hidden="true">
            <span
              className="block h-full rounded-full grow-x"
              style={css({ '--i': i, width: `${(e.count / max) * 100}%`, background: colorOf ? colorOf(e.key) : LIT })}
            />
          </span>
          <span className="font-semibold tabular-nums text-right min-w-[4.5rem]">
            {e.count} <span className="text-theme-muted font-semibold">({Math.round(e.share * 100)}%)</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Vertical columns with a value on top and a label below. */
export function Columns({
  values,
  labels,
  highlight,
  height = '4.5rem',
  showValues = true,
  ariaLabel,
}: {
  values: number[];
  labels: (string | null)[];
  highlight?: number | null;
  height?: string;
  showValues?: boolean;
  ariaLabel: string;
}) {
  const max = Math.max(1, ...values);
  return (
    <div role="img" aria-label={ariaLabel}>
      <div className="flex items-end gap-[3px]" style={{ height }} aria-hidden="true">
        {values.map((v, i) => (
          <div key={i} className="flex-1 flex flex-col items-center justify-end h-full gap-1" title={`${labels[i] ?? i}: ${v}`}>
            {showValues && <span className="text-2xs font-semibold leading-none">{v}</span>}
            <div
              className="w-full rounded-t-[4px] grow-y"
              style={css({
                '--i': i,
                height: `${Math.max(v > 0 ? 6 : 2, (v / max) * (showValues ? 78 : 100))}%`,
                background: v === 0 ? 'var(--color-elevated)' : highlight == null || highlight === i ? LIT : tint(LIT, 45),
              })}
            />
          </div>
        ))}
      </div>
      <div className="flex gap-[3px] mt-1 text-2xs text-theme-muted" aria-hidden="true">
        {labels.map((l, i) => (
          <span key={i} className="flex-1 text-center whitespace-nowrap overflow-visible">{l ?? ''}</span>
        ))}
      </div>
    </div>
  );
}

export function AttemptColumns({ attempts }: { attempts: AttemptStats }) {
  return (
    <Columns
      values={attempts.buckets}
      labels={['First try', '1 miss', '2 misses', '3 or more']}
      highlight={0}
      ariaLabel={`Failed submissions before the first Accepted: ${attempts.buckets[0]} problems solved first try, ${attempts.buckets[1]} after one miss, ${attempts.buckets[2]} after two, ${attempts.buckets[3]} after three or more.`}
    />
  );
}

export function HourColumns({ times }: { times: PracticeTimes }) {
  return (
    <Columns
      values={times.byHour}
      labels={times.byHour.map((_, h) => (h % 6 === 0 ? `${String(h).padStart(2, '0')}:00` : null))}
      highlight={times.peakHour}
      height="3.5rem"
      showValues={false}
      ariaLabel={
        times.peakHour === null
          ? 'No submissions yet.'
          : `Submissions by hour of day. Most are around ${String(times.peakHour).padStart(2, '0')}:00.`
      }
    />
  );
}

/** Cumulative solved problems by month, as a line that draws itself in. */
export function SolvedLine({ points }: { points: SolvedPoint[] }) {
  if (points.length < 2) return null;
  const max = points[points.length - 1].cumulative || 1;
  const xy = points.map((p, i) => [(i / (points.length - 1)) * 100, 30 - (p.cumulative / max) * 27] as const);
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join(' ');
  const fmt = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
  return (
    <div role="img" aria-label={`Solved problems grew from ${points[0].cumulative} in ${fmt(points[0].month)} to ${max} in ${fmt(points[points.length - 1].month)}.`}>
      <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="w-full h-16 block reveal-x" aria-hidden="true">
        <path d={`${line} L100 32 L0 32 Z`} fill={tint(LIT, 16)} />
        <path d={line} fill="none" stroke={LIT} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="flex justify-between text-2xs text-theme-muted mt-1" aria-hidden="true">
        <span>{fmt(points[0].month)}</span>
        <span>{fmt(points[points.length - 1].month)}</span>
      </div>
    </div>
  );
}
