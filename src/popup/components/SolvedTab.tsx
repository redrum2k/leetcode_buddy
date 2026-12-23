import { useState, useEffect } from 'react';
import { getAllSubmissions } from '@/lib/db/repos';
import { goToProblem } from '../nav';
import { EmptyState, Skeleton, useDataVersion } from '../ui';
import type { Difficulty } from '@/types';

type Filter = 'All' | Difficulty;

interface SolvedProblem {
  slug: string;
  title: string;
  difficulty: Difficulty;
  solvedAt: number;
}


const PAGE_SIZE = 12;

export function SolvedTab() {
  const [allSolved, setAllSolved] = useState<SolvedProblem[]>([]);
  const [filter, setFilter] = useState<Filter>('All');
  const [shown, setShown] = useState(PAGE_SIZE);
  const [loading, setLoading] = useState(true);
  const version = useDataVersion();

  useEffect(() => {
    getAllSubmissions().then((subs) => {
      const map = new Map<string, SolvedProblem>();
      for (const sub of subs) {
        if (sub.status !== 'Accepted') continue;
        const existing = map.get(sub.problemSlug);
        if (!existing || sub.timestamp > existing.solvedAt) {
          map.set(sub.problemSlug, {
            slug: sub.problemSlug,
            title: sub.title,
            difficulty: sub.difficulty,
            solvedAt: sub.timestamp,
          });
        }
      }
      const sorted = Array.from(map.values()).sort((a, b) => b.solvedAt - a.solvedAt);
      setAllSolved(sorted);
      setLoading(false);
    });
  }, [version]);

  const filtered = filter === 'All' ? allSolved : allSolved.filter((p) => p.difficulty === filter);
  const items = filtered.slice(0, shown);

  const handleFilter = (f: Filter) => {
    setFilter(f);
    setShown(PAGE_SIZE);
  };

  if (loading) return <Skeleton />;

  if (allSolved.length === 0) {
    return (
      <EmptyState title="Nothing solved yet">
        Accepted problems are listed here, newest first. If you have solved some already, sync on the Stats tab.
      </EmptyState>
    );
  }

  return (
    <div className="h-full overflow-y-auto p-4 flex flex-col gap-3">
      <div className="seg" role="group" aria-label="Difficulty">
        {(['All', 'Easy', 'Medium', 'Hard'] as Filter[]).map((f) => (
          <button key={f} onClick={() => handleFilter(f)} aria-pressed={filter === f} className="seg-item">
            {f === 'All' ? `All ${allSolved.length}` : f}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm text-theme-muted py-6 text-center">No {filter} problems solved yet.</p>
      ) : (
        <>
          <ul className="card overflow-hidden">
            {items.map((p) => (
              <li key={p.slug} className="border-b border-theme-border last:border-0">
                <button className="row-btn" onClick={() => void goToProblem(p.slug)}>
                  <span className="flex-1 min-w-0 text-sm font-medium truncate">{p.title}</span>
                  <span className="text-xs text-theme-muted whitespace-nowrap">{p.difficulty}</span>
                  <span className="w-12 text-right text-xs text-theme-muted tabular-nums whitespace-nowrap">
                    {new Date(p.solvedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {filtered.length > shown && (
            <button className="more-btn" onClick={() => setShown((n) => n + PAGE_SIZE)}>
              Show {Math.min(PAGE_SIZE, filtered.length - shown)} more
            </button>
          )}
        </>
      )}
    </div>
  );
}
