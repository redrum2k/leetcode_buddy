import { useEffect, useState } from 'react';
import { addMessageListener, type BgBackfillProgressMsg } from '@/lib/messaging';

export function BackfillProgress() {
  const [progress, setProgress] = useState<BgBackfillProgressMsg | null>(null);

  useEffect(() => {
    let hide: ReturnType<typeof setTimeout> | undefined;
    const remove = addMessageListener('BG_BACKFILL_PROGRESS', (msg) => {
      setProgress(msg);
      clearTimeout(hide);
      if (msg.phase === 'done') hide = setTimeout(() => setProgress(null), 1200);
    });
    return () => {
      remove();
      clearTimeout(hide);
    };
  }, []);

  if (!progress || progress.phase === 'done') return null;

  if (progress.phase === 'error') {
    return (
      <div className="tint-bad rounded-xl px-3 py-2.5 text-sm rise flex items-start justify-between gap-3" role="alert">
        <span>
          <strong className="font-bold">Sync stopped.</strong>{' '}
          {(progress.error ?? 'Something went wrong').replace(/[.\s]+$/, '')}. Check you're signed in to LeetCode, then sync again.
        </span>
        <button className="shrink-0 underline font-semibold" onClick={() => setProgress(null)}>
          Dismiss
        </button>
      </div>
    );
  }

  const label =
    progress.phase === 'submissions'
      ? `Reading submissions: ${progress.fetched} so far`
      : `Reading problem details: ${progress.fetched} of ${progress.total ?? '?'}`;

  const pct =
    progress.total != null && progress.total > 0
      ? Math.round((progress.fetched / progress.total) * 100)
      : null;

  return (
    <div className="card px-3 py-2.5 rise" role="status">
      <p className="text-sm font-semibold m-0 mb-2">{label}</p>
      <div className="h-1.5 rounded-full bg-theme-elevated overflow-hidden">
        {pct != null ? (
          <div
            className="h-full rounded-full transition-[width] duration-300"
            style={{ width: `${pct}%`, background: 'var(--color-lit)' }}
          />
        ) : (
          <div className="h-full shimmer" />
        )}
      </div>
    </div>
  );
}
