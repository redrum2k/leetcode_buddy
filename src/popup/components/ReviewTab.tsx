import { useEffect, useState } from 'react';
import { getAllSubmissions } from '@/lib/db/repos';
import { computeReviewQueue, REVIEW_INTERVALS_DAYS, type ReviewItem, type ReviewQueue } from '@/lib/review/queue';
import { DIFF_COLOR, EmptyState, Section, Skeleton, useDataVersion } from '../ui';

const PAGE_SIZE = 8;
const UPCOMING_SHOWN = 5;

function shortDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function whyLine(item: ReviewItem): string {
  const fails = plural(item.failedAttempts, 'failed attempt');
  if (item.lastAcceptedAt === null) return `Not solved yet · ${fails}`;
  if (item.kind === 'retry') return `Failed again since you solved it · ${fails}`;
  return `Solved ${shortDate(item.lastAcceptedAt)} · ${fails} · round ${item.step + 1} of ${REVIEW_INTERVALS_DAYS.length}`;
}

function whenLine(item: ReviewItem): string {
  if (item.daysOverdue === 0) return 'Due today';
  if (item.daysOverdue > 0) return `Due ${plural(item.daysOverdue, 'day')} ago`;
  return item.daysOverdue === -1 ? 'Tomorrow' : `In ${-item.daysOverdue} days`;
}

function Row({ item, index }: { item: ReviewItem; index: number }) {
  return (
    <li className="rise" style={{ ['--i' as string]: index }}>
      <a
        href={`https://leetcode.com/problems/${item.slug}/`}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-start justify-between gap-3 px-3 py-2.5 rounded-xl bg-theme-surface border border-theme-border hover:border-theme-accent-ink transition-colors group"
      >
        <span className="min-w-0 flex flex-col gap-0.5">
          <span className="text-sm font-bold text-theme-text truncate group-hover:text-theme-accent-ink transition-colors">
            {item.title}
          </span>
          <span className="text-2xs text-theme-muted">{whyLine(item)}</span>
        </span>
        <span className="shrink-0 flex flex-col items-end gap-0.5">
          <span className="text-xs font-bold" style={{ color: DIFF_COLOR[item.difficulty] }}>
            {item.difficulty}
          </span>
          <span className="text-2xs text-theme-muted tabular-nums whitespace-nowrap">{whenLine(item)}</span>
        </span>
      </a>
    </li>
  );
}

export function ReviewTab() {
  const [queue, setQueue] = useState<ReviewQueue | null>(null);
  const [hasData, setHasData] = useState(false);
  const [shown, setShown] = useState(PAGE_SIZE);
  const version = useDataVersion();

  useEffect(() => {
    getAllSubmissions().then((subs) => {
      setHasData(subs.length > 0);
      setQueue(computeReviewQueue(subs, Date.now()));
    });
  }, [version]);

  if (!queue) return <Skeleton />;

  if (!hasData) {
    return (
      <EmptyState title="Nothing to review yet">
        Problems that take you more than one try come back here a few days later. Sync on the Stats tab if you have
        submissions already.
      </EmptyState>
    );
  }

  const { due, upcoming, learned } = queue;

  if (due.length === 0 && upcoming.length === 0) {
    return (
      <EmptyState mood="celebrate" title="Nothing to review">
        {learned > 0
          ? `${plural(learned, 'problem')} learned, and nothing else has given you trouble.`
          : 'Everything you solved went through on the first try. Problems that take more than one try will come back here.'}
      </EmptyState>
    );
  }

  const visible = due.slice(0, shown);

  return (
    <div className="h-full overflow-y-auto p-4 flex flex-col gap-5">
      <Section
        title={due.length === 0 ? 'Nothing due today' : `Due now (${due.length})`}
        note={learned > 0 ? `${learned} learned` : undefined}
      >
        {due.length === 0 ? (
          <p className="text-sm text-theme-muted">You are caught up. The next ones are listed below.</p>
        ) : (
          <>
            <ul className="flex flex-col gap-2">
              {visible.map((item, i) => (
                <Row key={item.slug} item={item} index={Math.max(0, i - (shown - PAGE_SIZE))} />
              ))}
            </ul>
            {due.length > shown && (
              <button
                onClick={() => setShown((n) => n + PAGE_SIZE)}
                className="self-start text-xs font-bold text-theme-accent-ink px-2 py-1 rounded hover:bg-theme-elevated transition-colors"
              >
                Show {Math.min(PAGE_SIZE, due.length - shown)} more
              </button>
            )}
          </>
        )}
      </Section>

      {upcoming.length > 0 && (
        <Section
          title="Coming up"
          note={upcoming.length > UPCOMING_SHOWN ? `${upcoming.length - UPCOMING_SHOWN} more after these` : undefined}
          index={1}
        >
          <ul className="flex flex-col gap-2">
            {upcoming.slice(0, UPCOMING_SHOWN).map((item, i) => (
              <Row key={item.slug} item={item} index={i} />
            ))}
          </ul>
        </Section>
      )}

      <p className="text-2xs text-theme-muted leading-relaxed">
        A problem lands here once a submission fails. Unsolved ones return the next day; solved ones after{' '}
        {REVIEW_INTERVALS_DAYS.slice(0, -1).join(', ')} and {REVIEW_INTERVALS_DAYS[REVIEW_INTERVALS_DAYS.length - 1]} days.
        Getting it Accepted again on LeetCode moves it along; there is nothing to tick off here.
      </p>
    </div>
  );
}
