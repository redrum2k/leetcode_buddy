import { useState, useEffect } from 'react';
import { getAllSubmissions } from '@/lib/db/repos';
import { DIFF_COLOR, EmptyState, Skeleton, tint, useDataVersion } from '../ui';
import type { Difficulty } from '@/types';

type Filter = 'All' | Difficulty;

interface SolvedProblem {
  slug: string;
  title: string;
  difficulty: Difficulty;
  solvedAt: number;
}


const PAGE_SIZE = 10;

export function SolvedTab() {
  const [allSolved, setAllSolved] = useState<SolvedProblem[]>([]);
  const [filter, setFilter] = useState<Filter>('All');
  const [page, setPage] = useState(0);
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
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const items = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const handleFilter = (f: Filter) => {
    setFilter(f);
    setPage(0);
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
    <div className="flex flex-col h-full">
      {/* Filter pills */}
      <div className="flex gap-1.5 px-4 pt-3 pb-2.5 shrink-0">
        {(['All', 'Easy', 'Medium', 'Hard'] as Filter[]).map((f) => {
          const active = filter === f;
          const diffColor = f !== 'All' ? DIFF_COLOR[f as Difficulty] : 'var(--color-accent-ink)';
          return (
            <button
              key={f}
              onClick={() => handleFilter(f)}
              aria-pressed={active}
              className="flex-1 py-1.5 rounded-lg text-xs font-bold transition-colors"
              style={
                active
                  ? { backgroundColor: tint(diffColor, 14), color: diffColor, border: `1px solid ${tint(diffColor, 55)}` }
                  : { backgroundColor: 'transparent', color: 'var(--color-muted)', border: '1px solid var(--color-border)' }
              }
            >
              {f === 'All' ? `All (${allSolved.length})` : f}
            </button>
          );
        })}
      </div>

      {/* Problem list */}
      <div className="flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="flex items-center justify-center h-24 text-theme-muted text-sm">
            No {filter} problems solved yet
          </div>
        ) : (
          items.map((p, i) => (
            <a
              key={`${p.slug}-${safePage}-${filter}`}
              href={`https://leetcode.com/problems/${p.slug}/`}
              target="_blank"
              rel="noopener noreferrer"
              className="rise flex items-center justify-between px-4 py-2.5 border-b border-theme-border last:border-0 hover:bg-theme-surface transition-colors group"
              style={{ ['--i' as string]: i }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-theme-muted text-2xs w-5 text-right shrink-0 tabular-nums ">
                  {safePage * PAGE_SIZE + i + 1}
                </span>
                <span className="text-sm text-theme-text truncate group-hover:text-theme-accent-ink transition-colors">
                  {p.title}
                </span>
              </div>
              <div className="flex items-center gap-2.5 shrink-0 ml-2">
                <span
                  className="text-xs font-bold"
                  style={{ color: DIFF_COLOR[p.difficulty] }}
                >
                  {p.difficulty}
                </span>
                <span className="text-2xs text-theme-muted tabular-nums">
                  {new Date(p.solvedAt).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                  })}
                </span>
              </div>
            </a>
          ))
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-2 border-t border-theme-border shrink-0 bg-theme-base">
          <button
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={safePage === 0}
            className="text-xs text-theme-muted hover:text-theme-text disabled:opacity-40 disabled:cursor-not-allowed px-2 py-1 rounded transition-colors hover:bg-theme-elevated"
          >
            Previous
          </button>
          <span className="text-2xs text-theme-muted">
            Page {safePage + 1} of {totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            disabled={safePage >= totalPages - 1}
            className="text-xs text-theme-muted hover:text-theme-text disabled:opacity-40 disabled:cursor-not-allowed px-2 py-1 rounded transition-colors hover:bg-theme-elevated"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
