import { useState, useEffect } from 'react';
import { getAllSubmissions, getProblemsBySlug } from '@/lib/db/repos';
import { computeProblemAreas, type ProblemArea } from '@/lib/scoring/problemAreas';
import { getSimilarProblems, type SimilarQuestion } from '@/lib/scoring/similarProblems';
import { topicProgress, type TopicProgress } from '@/lib/stats/activity';
import { DIFF_COLOR, EmptyState, Skeleton, useDataVersion } from '../ui';
import type { Submission, Difficulty } from '@/types';


interface RevisitProblem {
  slug: string;
  title: string;
  difficulty: Difficulty;
  failCount: number;
}

function computeRevisit(failedSubmissions: Submission[]): RevisitProblem[] {
  const bySlug = new Map<string, RevisitProblem>();
  for (const sub of failedSubmissions) {
    const existing = bySlug.get(sub.problemSlug);
    if (!existing) {
      bySlug.set(sub.problemSlug, {
        slug: sub.problemSlug,
        title: sub.title,
        difficulty: sub.difficulty,
        failCount: 1,
      });
    } else {
      existing.failCount++;
    }
  }
  return Array.from(bySlug.values())
    .filter((p) => p.failCount >= 2)
    .sort((a, b) => b.failCount - a.failCount);
}

async function computePractice(
  failedSubmissions: Submission[],
  allSubmissions: Submission[],
): Promise<SimilarQuestion[]> {
  const slugs = [...new Set(failedSubmissions.map((s) => s.problemSlug))];
  const problems = await getProblemsBySlug(slugs);
  const seen = new Set<string>();
  const result: SimilarQuestion[] = [];
  for (const problem of problems) {
    const { unsolvedSimilar } = getSimilarProblems(problem, allSubmissions);
    for (const q of unsolvedSimilar) {
      if (!seen.has(q.titleSlug)) {
        seen.add(q.titleSlug);
        result.push(q);
      }
    }
  }
  return result;
}

function ProblemLink({ slug, title }: { slug: string; title: string }) {
  return (
    <a
      href={`https://leetcode.com/problems/${slug}/`}
      target="_blank"
      rel="noopener noreferrer"
      className="hover:text-theme-accent-ink hover:underline transition-colors truncate"
    >
      {title}
    </a>
  );
}

const CAP = 10;

function SectionHeading({ children, count }: { children: string; count: number }) {
  if (count === 0) return null;
  return (
    <h3 className="text-xs text-theme-muted font-bold mb-1 px-4 mt-2.5">
      {children}
    </h3>
  );
}

interface TopicRowProps {
  area: ProblemArea;
  progress: TopicProgress | undefined;
  index: number;
  allSubmissions: Submission[];
  isExpanded: boolean;
  onToggle: () => void;
}

function TopicRow({ area, progress, index, allSubmissions, isExpanded, onToggle }: TopicRowProps) {
  const [practice, setPractice] = useState<SimilarQuestion[]>([]);
  const [revisit, setRevisit] = useState<RevisitProblem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [showMorePractice, setShowMorePractice] = useState(false);
  const [showMoreRevisit, setShowMoreRevisit] = useState(false);

  useEffect(() => {
    if (!isExpanded || loaded) return;
    void (async () => {
      const [p, r] = await Promise.all([
        computePractice(area.failedSubmissions, allSubmissions),
        Promise.resolve(computeRevisit(area.failedSubmissions)),
      ]);
      setPractice(p);
      setRevisit(r);
      setLoaded(true);
    })();
  }, [isExpanded, loaded, area, allSubmissions]);

  const failPct = Math.round(area.failRate * 100);
  const failColor = failPct >= 60 ? 'var(--color-bad)' : failPct >= 35 ? 'var(--color-warn)' : 'var(--color-lit)';

  const visibleRevisit = showMoreRevisit ? revisit : revisit.slice(0, CAP);
  const visiblePractice = showMorePractice ? practice : practice.slice(0, CAP);

  return (
    <div className="border-b border-theme-border last:border-0 rise" style={{ ['--i' as string]: Math.min(index, 12) }}>
      <button
        onClick={onToggle}
        aria-expanded={isExpanded}
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-theme-surface transition-colors text-left"
      >
        <div
          className="w-10 h-10 rounded-xl bg-theme-accent-tint flex flex-col items-center justify-center shrink-0"
          title="Pain score: failed submissions weighted Easy 3, Medium 2, Hard 1"
        >
          <span className="text-sm font-black leading-none text-theme-accent-ink">{area.painScore}</span>
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-extrabold capitalize leading-tight m-0 truncate">
            {area.topic.replace(/-/g, ' ')}
          </p>
          <div className="flex items-center gap-2 mt-1.5">
            <div
              className="flex-1 h-1.5 rounded-full bg-theme-elevated overflow-hidden"
              role="img"
              aria-label={`${failPct}% of submissions failed`}
              title="Share of your submissions in this topic that failed"
            >
              <div className="h-full rounded-full grow-x" style={{ width: `${failPct}%`, background: failColor }} />
            </div>
            <span className="w-14 text-right text-2xs font-bold tabular-nums whitespace-nowrap" style={{ color: failColor }} aria-hidden="true">
              {failPct}% fail
            </span>
          </div>
          <p className="flex items-center gap-3 text-2xs font-bold tabular-nums mt-1 m-0">
            {progress && (
              <span style={{ color: 'var(--color-good)' }} title="Problems solved, of those you tried">
                <span aria-hidden="true">✓ {progress.solved}/{progress.attempted}</span>
                <span className="sr-only">solved {progress.solved} of {progress.attempted} tried</span>
              </span>
            )}
            <span style={{ color: 'var(--color-bad)' }} title="Failed submissions">
              <span aria-hidden="true">✕ {area.failedSubmissions.length}</span>
              <span className="sr-only">{area.failedSubmissions.length} failed submissions</span>
            </span>
          </p>
        </div>
        <svg
          className={`w-4 h-4 text-theme-muted transition-transform duration-200 shrink-0 ${isExpanded ? 'rotate-180' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2.4}
          aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Expandable — CSS grid height animation */}
      <div
        className={`grid transition-all duration-200 ease-in-out ${
          isExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
        }`}
      >
        <div className="overflow-hidden bg-theme-surface">
          <div className="pb-2 border-t border-theme-border">
            {!loaded && (
              <p className="px-4 py-3 text-xs text-theme-muted italic">Loading…</p>
            )}

            {loaded && revisit.length === 0 && practice.length === 0 && (
              <p className="px-4 py-3 text-xs text-theme-muted italic">
                Nothing to suggest for this topic yet.
              </p>
            )}

            {revisit.length > 0 && (
              <>
                <SectionHeading count={revisit.length}>Revisit these</SectionHeading>
                {visibleRevisit.map((p) => (
                  <div
                    key={p.slug}
                    className="flex items-center justify-between px-4 py-1.5 hover:bg-theme-elevated transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="text-2xs font-bold w-4 text-center shrink-0"
                        style={{ color: DIFF_COLOR[p.difficulty] }}
                      >
                        {p.difficulty[0]}
                      </span>
                      <span className="text-xs text-theme-muted min-w-0">
                        <ProblemLink slug={p.slug} title={p.title} />
                      </span>
                    </div>
                    <span className="text-2xs text-theme-muted shrink-0 ml-2 tabular-nums">
                      failed {p.failCount} times
                    </span>
                  </div>
                ))}
                {revisit.length > CAP && (
                  <button
                    onClick={() => setShowMoreRevisit((v) => !v)}
                    className="px-4 py-1 text-2xs text-theme-accent-ink hover:text-theme-accent-ink transition-colors"
                  >
                    {showMoreRevisit ? 'Show less' : `+${revisit.length - CAP} more`}
                  </button>
                )}
              </>
            )}

            {practice.length > 0 && (
              <>
                <SectionHeading count={practice.length}>Practice these</SectionHeading>
                {visiblePractice.map((q) => {
                  const diff = (q.difficulty as Difficulty) in DIFF_COLOR
                    ? (q.difficulty as Difficulty)
                    : 'Medium';
                  return (
                    <div
                      key={q.titleSlug}
                      className="flex items-center gap-2 px-4 py-1.5 hover:bg-theme-elevated transition-colors min-w-0"
                    >
                      <span
                        className="text-2xs font-bold w-4 text-center shrink-0"
                        style={{ color: DIFF_COLOR[diff] }}
                      >
                        {diff[0]}
                      </span>
                      <span className="text-xs text-theme-muted min-w-0">
                        <ProblemLink slug={q.titleSlug} title={q.title} />
                      </span>
                    </div>
                  );
                })}
                {practice.length > CAP && (
                  <button
                    onClick={() => setShowMorePractice((v) => !v)}
                    className="px-4 py-1 text-2xs text-theme-accent-ink hover:text-theme-accent-ink transition-colors"
                  >
                    {showMorePractice ? 'Show less' : `+${practice.length - CAP} more`}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProblemAreasTab() {
  const [areas, setAreas] = useState<ProblemArea[]>([]);
  const [progress, setProgress] = useState<Map<string, TopicProgress>>(new Map());
  const [allSubmissions, setAllSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const version = useDataVersion();

  useEffect(() => {
    getAllSubmissions().then((subs) => {
      setAreas(computeProblemAreas(subs));
      setProgress(new Map(topicProgress(subs).map((t) => [t.topic, t])));
      setAllSubmissions(subs);
      setLoading(false);
    });
  }, [version]);

  const toggle = (topic: string) => {
    setExpanded((prev) => (prev === topic ? null : topic));
  };

  if (loading) return <Skeleton />;

  if (areas.length === 0) {
    return (
      <EmptyState mood="celebrate" title="No weak spots on record">
        {allSubmissions.length === 0
          ? 'Sync your submissions on the Stats tab and the topics that trip you up will show here.'
          : 'Every submission so far was accepted. Topics appear here once something fails.'}
      </EmptyState>
    );
  }

  return (
    <div className="flex flex-col">
      <p className="px-4 pt-2 pb-2 text-xs text-theme-muted m-0 leading-relaxed">
        Ranked by pain score: a failed Easy counts 3, Medium 2, Hard 1.
      </p>
      {areas.map((area, i) => (
        <TopicRow
          key={area.topic}
          area={area}
          progress={progress.get(area.topic)}
          index={i}
          allSubmissions={allSubmissions}
          isExpanded={expanded === area.topic}
          onToggle={() => toggle(area.topic)}
        />
      ))}
    </div>
  );
}
