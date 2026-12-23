import { useCallback, useEffect, useState } from 'react';
import { getAllSubmissions } from '@/lib/db/repos';
import { sendMessageWithResponse, type BgSyncResultMsg } from '@/lib/messaging';
import {
  computeReviewQueue,
  REVIEW_INTERVALS_DAYS,
  standingOf,
  urgencyOf,
  type ReviewItem,
  type ReviewQueue,
  type Urgency,
} from '@/lib/review/queue';
import { DIFF_COLOR, EmptyState, Skeleton, tint, useDataVersion } from '../ui';

const PAGE_SIZE = 8;

const URGENCY_COLOR: Record<Urgency, string> = {
  today: 'var(--color-lit)',
  late: 'var(--color-warn)',
  'very-late': 'var(--color-bad)',
};

function dueText(daysOverdue: number, short = false): string {
  if (daysOverdue === 0) return short ? 'Today' : 'Due today';
  if (daysOverdue > 0) return short ? `${daysOverdue}d late` : `${daysOverdue} ${daysOverdue === 1 ? 'day' : 'days'} late`;
  if (daysOverdue === -1) return 'Tomorrow';
  return short ? `in ${-daysOverdue}d` : `In ${-daysOverdue} days`;
}

function kindText(item: ReviewItem): string {
  if (item.lastAcceptedAt === null) return 'Not solved yet';
  if (item.kind === 'retry') return 'Failed again';
  return `Round ${item.step + 1} of ${REVIEW_INTERVALS_DAYS.length}`;
}

/** Sends the LeetCode tab in front to the problem, or opens one if there is none. */
async function goToProblem(slug: string): Promise<void> {
  const url = `https://leetcode.com/problems/${slug}/`;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  // `url` is only readable for LeetCode tabs, so any other tab is left alone.
  if (tab?.id !== undefined && tab.url?.startsWith('https://leetcode.com/')) {
    await chrome.tabs.update(tab.id, { url });
  } else {
    await chrome.tabs.create({ url });
  }
}

function Chip({ color, children, label }: { color: string; children: React.ReactNode; label?: string }) {
  return (
    <span
      aria-label={label}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold whitespace-nowrap"
      style={{ color, backgroundColor: tint(color, 14), border: `1px solid ${tint(color, 45)}` }}
    >
      {children}
    </span>
  );
}

function Fails({ count }: { count: number }) {
  return (
    <span className="text-xs font-bold tabular-nums whitespace-nowrap" style={{ color: 'var(--color-bad)' }}>
      <span aria-hidden="true">✕ {count}</span>
      <span className="sr-only">
        failed {count} {count === 1 ? 'time' : 'times'}
      </span>
    </span>
  );
}

/** One compact row: urgency edge, title, fail count, when. Opens the problem. */
function QueueRow({ item, onOpen }: { item: ReviewItem; onOpen: (item: ReviewItem) => void }) {
  const color = item.daysOverdue < 0 ? 'var(--color-muted)' : URGENCY_COLOR[urgencyOf(item.daysOverdue)];
  return (
    <li className="border-b border-theme-border last:border-0">
      <button
        onClick={() => onOpen(item)}
        className="w-full flex items-center gap-2.5 pl-0 pr-3 py-2 text-left hover:bg-theme-elevated transition-colors"
      >
        <span aria-hidden="true" className="self-stretch w-1 rounded-r" style={{ backgroundColor: color }} />
        <span className="flex-1 min-w-0 text-sm font-semibold truncate">{item.title}</span>
        <Fails count={item.failedAttempts} />
        <span className="w-16 text-right text-xs font-bold tabular-nums whitespace-nowrap" style={{ color }}>
          {dueText(item.daysOverdue, true)}
        </span>
      </button>
    </li>
  );
}

type Check =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'not-yet' }
  | { state: 'error'; message: string };

export function ReviewTab() {
  const [queue, setQueue] = useState<ReviewQueue | null>(null);
  const [hasData, setHasData] = useState(false);
  const [currentSlug, setCurrentSlug] = useState<string | null>(null);
  const [check, setCheck] = useState<Check>({ state: 'idle' });
  const [done, setDone] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [shownLater, setShownLater] = useState(PAGE_SIZE);
  const version = useDataVersion();

  const load = useCallback(async (): Promise<ReviewQueue> => {
    const subs = await getAllSubmissions();
    const next = computeReviewQueue(subs, Date.now());
    setHasData(subs.length > 0);
    setQueue(next);
    return next;
  }, []);

  useEffect(() => {
    void load();
  }, [load, version]);

  if (!queue) return <Skeleton />;

  if (!hasData) {
    return (
      <EmptyState title="Nothing to review yet">
        Problems that take you more than one try come back here a few days later.
      </EmptyState>
    );
  }

  const { due, upcoming, learned } = queue;
  const current = due.find((i) => i.slug === currentSlug) ?? due[0] ?? null;
  const rest = due.filter((i) => i !== current);

  const open = (item: ReviewItem) => {
    setCurrentSlug(item.slug);
    setCheck({ state: 'idle' });
    setDone(null);
    void goToProblem(item.slug);
  };

  const checkSolved = async (item: ReviewItem) => {
    setCheck({ state: 'checking' });
    setDone(null);
    try {
      const result = await sendMessageWithResponse<'POPUP_CHECK_SUBMISSIONS', BgSyncResultMsg>({
        type: 'POPUP_CHECK_SUBMISSIONS',
      });
      if (!result?.ok) {
        setCheck({ state: 'error', message: result?.error ?? 'No answer from LeetCode' });
        return;
      }
      const standing = standingOf(await load(), item.slug);
      if (standing.state === 'due') {
        setCheck({ state: 'not-yet' });
        return;
      }
      setCheck({ state: 'idle' });
      setCurrentSlug(null);
      setDone(
        standing.state === 'learned'
          ? `${item.title} is learned. It won't come back.`
          : `${item.title} is solved. Back ${dueText(-standing.inDays).toLowerCase()}.`,
      );
    } catch {
      setCheck({ state: 'error', message: 'No answer from the extension' });
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 flex flex-col gap-4">
      <div role="status" aria-live="polite" className="empty:hidden">
        {done && (
          <p
            className="rise text-sm font-bold px-3 py-2 rounded-xl"
            style={{ color: 'var(--color-good)', backgroundColor: tint('var(--color-good)', 12) }}
          >
            <span aria-hidden="true">✓ </span>
            {done}
          </p>
        )}
      </div>

      {current ? (
        <section
          aria-label="Next up"
          className="card p-4 flex flex-col gap-3"
          style={{ borderLeft: `4px solid ${URGENCY_COLOR[urgencyOf(current.daysOverdue)]}` }}
        >
          <div className="flex items-baseline justify-between gap-3 text-xs text-theme-muted">
            <span className="font-bold">Next up</span>
            <span className="tabular-nums">{due.length} due</span>
          </div>
          <h2 className="text-lg font-extrabold leading-snug">{current.title}</h2>
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip color={URGENCY_COLOR[urgencyOf(current.daysOverdue)]}>{dueText(current.daysOverdue)}</Chip>
            <Chip color="var(--color-bad)" label={`Failed ${current.failedAttempts} ${current.failedAttempts === 1 ? 'time' : 'times'}`}>
              <span aria-hidden="true">✕</span> Failed {current.failedAttempts}×
            </Chip>
            <Chip color={DIFF_COLOR[current.difficulty]}>{current.difficulty}</Chip>
            <span className="text-xs text-theme-muted">{kindText(current)}</span>
          </div>
          <div className="flex gap-2">
            <button className="btn btn-primary flex-1" onClick={() => open(current)}>
              Open problem
            </button>
            <button
              className="btn flex-1"
              onClick={() => void checkSolved(current)}
              disabled={check.state === 'checking'}
            >
              {check.state === 'checking' ? 'Checking…' : 'Solved'}
            </button>
          </div>
          <div role="status" aria-live="polite" className="empty:hidden">
            {check.state === 'not-yet' && (
              <p className="text-xs font-bold" style={{ color: 'var(--color-warn)' }}>
                No new Accepted for this one on LeetCode yet.
              </p>
            )}
            {check.state === 'error' && (
              <p className="text-xs font-bold" style={{ color: 'var(--color-bad)' }}>
                Couldn't check: {check.message.replace(/[.\s]+$/, '')}. Sign in to LeetCode and try again.
              </p>
            )}
          </div>
        </section>
      ) : (
        <section className="card p-4 flex flex-col gap-1">
          <h2 className="text-base font-extrabold">Nothing due today</h2>
          {upcoming[0] && (
            <p className="text-sm text-theme-muted">
              Next: {upcoming[0].title}, {dueText(upcoming[0].daysOverdue).toLowerCase()}.
            </p>
          )}
        </section>
      )}

      {rest.length > 0 && (
        <section aria-label="Also due" className="flex flex-col gap-1.5">
          <h2 className="section-title">Also due</h2>
          <ul className="card overflow-hidden">
            {rest.slice(0, shown).map((item) => (
              <QueueRow key={item.slug} item={item} onOpen={open} />
            ))}
          </ul>
          {rest.length > shown && (
            <button
              onClick={() => setShown((n) => n + PAGE_SIZE)}
              className="self-start text-xs font-bold text-theme-accent-ink px-2 py-1 rounded hover:bg-theme-elevated transition-colors"
            >
              Show {Math.min(PAGE_SIZE, rest.length - shown)} more
            </button>
          )}
        </section>
      )}

      {upcoming.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-theme-muted font-semibold py-1 rounded">
            {upcoming.length} coming up, next {dueText(upcoming[0].daysOverdue).toLowerCase()}
          </summary>
          <ul className="card overflow-hidden mt-1.5">
            {upcoming.slice(0, shownLater).map((item) => (
              <QueueRow key={item.slug} item={item} onOpen={(i) => void goToProblem(i.slug)} />
            ))}
          </ul>
          {upcoming.length > shownLater && (
            <button
              onClick={() => setShownLater((n) => n + PAGE_SIZE)}
              className="mt-1.5 text-xs font-bold text-theme-accent-ink px-2 py-1 rounded hover:bg-theme-elevated transition-colors"
            >
              Show {Math.min(PAGE_SIZE, upcoming.length - shownLater)} more
            </button>
          )}
        </details>
      )}

      <details className="text-xs text-theme-muted">
        <summary className="cursor-pointer font-semibold py-1 rounded">
          How this works{learned > 0 ? ` · ${learned} learned` : ''}
        </summary>
        <p className="mt-1 leading-relaxed">
          Failed problems return the next day; solved ones after {REVIEW_INTERVALS_DAYS.join(', ')} days.
        </p>
      </details>
    </div>
  );
}
