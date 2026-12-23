import { useCallback, useEffect } from 'react';
import { sendMessage } from '@/lib/messaging';
import { usePrefs } from '../hooks/usePrefs';
import { useStats, TREND_DAYS } from '../hooks/useStats';
import { ProgressBar } from './ProgressBar';
import { BackfillProgress } from './BackfillProgress';
import { ModuleSelector } from './ModuleSelector';
import { Calendar, StackBar, BarList, AttemptColumns, HourColumns, Columns, SolvedLine } from './charts';
import { catchUpDue } from '@/lib/sync';
import { Count, EmptyState, Section, Skeleton, useDataVersion, tint } from '../ui';
import { nextDayStart, type PeriodSummary } from '@/lib/stats/activity';
import type { SubmissionStatus } from '@/types';

function Delta({ now, before, unit = '', higherIsBetter = true }: { now: number; before: number; unit?: string; higherIsBetter?: boolean }) {
  const d = Math.round(now - before);
  if (d === 0) return <NoDelta label="no change" />;
  const good = d > 0 === higherIsBetter;
  return (
    <span className={good ? 'text-theme-good' : 'text-theme-bad'}>
      <span aria-hidden="true">{d > 0 ? '▲' : '▼'}</span>
      <span className="sr-only">{d > 0 ? 'up' : 'down'}</span> {Math.abs(d)}
      {unit && ` ${unit}`}
      <span className="sr-only"> from the {TREND_DAYS} days before</span>
    </span>
  );
}

function NoDelta({ label }: { label: string }) {
  return (
    <span className="text-theme-muted">
      <span aria-hidden="true">–</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

function TrendFigure({ label, value, suffix, children }: { label: string; value: number; suffix?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <dt className="text-xs text-theme-muted">{label}</dt>
      <dd className="m-0 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
        <span className="text-xl font-bold leading-none tracking-tight">
          <Count value={value} suffix={suffix} />
        </span>
        <span className="text-xs font-semibold whitespace-nowrap">{children}</span>
      </dd>
    </div>
  );
}

const pct = (p: PeriodSummary) => (p.acceptanceRate === null ? 0 : Math.round(p.acceptanceRate * 100));

const VERDICT_SHORT: Partial<Record<SubmissionStatus, string>> = {
  'Wrong Answer': 'Wrong answer',
  'Time Limit Exceeded': 'Time limit',
  'Memory Limit Exceeded': 'Memory limit',
  'Runtime Error': 'Runtime error',
  'Compile Error': 'Compile error',
};

function formatSynced(ts: number | null): string {
  if (!ts) return 'Not synced yet';
  const min = Math.round((Date.now() - ts) / 60_000);
  if (min < 1) return 'Synced just now';
  if (min < 60) return `Synced ${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `Synced ${h} h ago`;
  return `Synced ${new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

export function StatsTab() {
  const { prefs, updatePref, prefsLoaded } = usePrefs();
  const version = useDataVersion();
  const { stats, loading, error } = useStats(prefs.selectedModuleSlug, version);

  useEffect(() => {
    if (!prefsLoaded) return;
    if (prefs.lastBackfill === null && !prefs.backfillInProgress) {
      void sendMessage({ type: 'POPUP_TRIGGER_BACKFILL' });
    } else if (catchUpDue(prefs.lastBackfill, Date.now()) && !prefs.backfillInProgress) {
      // Picks up anything submitted where the extension was not watching.
      void sendMessage({ type: 'POPUP_TRIGGER_BACKFILL', catchUp: true });
    }
  }, [prefsLoaded]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRefresh = useCallback(async () => {
    await sendMessage({ type: 'POPUP_TRIGGER_BACKFILL' });
  }, []);

  const handleModuleChange = useCallback(
    async (slug: string | null) => {
      await updatePref({ selectedModuleSlug: slug });
      await sendMessage({ type: 'POPUP_SET_MODULE', slug });
    },
    [updatePref],
  );

  if (loading) return <Skeleton lines={5} />;

  if (error) {
    return (
      <EmptyState
        mood="encourage"
        title="Couldn't read your saved submissions"
        action={<button className="btn btn-primary" onClick={() => void handleRefresh()}>Sync again</button>}
      >
        {error}
      </EmptyState>
    );
  }

  if (!stats || stats.totalSubmissions === 0) {
    return (
      <div className="flex flex-col h-full">
        <BackfillProgress />
        <EmptyState
          mood={prefs.backfillInProgress ? 'busy' : 'idle'}
          title={prefs.backfillInProgress ? 'Collecting your submissions' : 'Nothing to show yet'}
          action={
            !prefs.backfillInProgress && (
              <button className="btn btn-primary" onClick={() => void handleRefresh()}>Sync submissions</button>
            )
          }
        >
          {prefs.backfillInProgress
            ? 'This takes a moment the first time. LeetCode is asked politely, a page at a time.'
            : 'Sign in to LeetCode in this browser, then sync. Your history stays on this computer.'}
        </EmptyState>
      </div>
    );
  }

  const { streaks, trend, attempts, times } = stats;
  // LeetCode's day rolls over at 00:00 UTC; show that moment on the user's clock.
  const resetTime = new Date(nextDayStart(Date.now())).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const solved = stats.easySolved + stats.mediumSolved + stats.hardSolved;
  const planPct = stats.planProgress
    ? Math.round((stats.planProgress.solved / Math.max(1, stats.planProgress.total)) * 100)
    : 0;
  const peak = times.peakHour === null ? null : `${String(times.peakHour).padStart(2, '0')}:00`;

  return (
    <div className="p-4 pb-6 flex flex-col gap-7">
      <BackfillProgress />

      {/* The one thing to look at first: the streak, the calendar behind it, and the last month. */}
      <section className="card p-4 flex flex-col gap-3 rise" aria-label="Streak and recent activity">
        <div className="flex items-end justify-between gap-3">
          <h2 className="flex items-baseline gap-2">
            <span className="text-4xl font-extrabold leading-none tracking-tight text-theme-accent-ink">
              <Count value={streaks.current} />
            </span>
            <span className="text-sm font-semibold">day streak</span>
          </h2>
          <span className="text-xs text-theme-muted">
            Longest {streaks.longest} {streaks.longest === 1 ? 'day' : 'days'}
          </span>
        </div>
        <Calendar days={stats.calendar} />
        <p className="text-xs text-theme-muted m-0">
          {streaks.current > 0 && !streaks.practisedToday
            ? `Submit before ${resetTime} to keep the streak.`
            : `Any submission counts. New day at ${resetTime}.`}
        </p>
        <div className="border-t border-theme-border pt-3 flex flex-col gap-2">
          <h3 className="text-xs font-semibold text-theme-muted">Last {TREND_DAYS} days</h3>
          <dl className="grid grid-cols-3 gap-3 m-0">
            <TrendFigure label="Newly solved" value={trend.current.newlySolved}>
              <Delta now={trend.current.newlySolved} before={trend.previous.newlySolved} />
            </TrendFigure>
            <TrendFigure label="Submissions" value={trend.current.submissions}>
              <Delta now={trend.current.submissions} before={trend.previous.submissions} />
            </TrendFigure>
            <TrendFigure label="Accepted" value={pct(trend.current)} suffix="%">
              {trend.current.acceptanceRate === null || trend.previous.acceptanceRate === null ? (
                <NoDelta label="nothing to compare" />
              ) : (
                <Delta now={pct(trend.current)} before={pct(trend.previous)} unit="pp" />
              )}
            </TrendFigure>
          </dl>
        </div>
      </section>

      <Section index={2} title="Solved" note={<><Count value={solved} /> {solved === 1 ? 'problem' : 'problems'}</>}>
        <StackBar
          parts={[
            { label: 'Easy', value: stats.easySolved, color: 'var(--color-easy)' },
            { label: 'Medium', value: stats.mediumSolved, color: 'var(--color-medium)' },
            { label: 'Hard', value: stats.hardSolved, color: 'var(--color-hard)' },
          ]}
        />
        <SolvedLine points={stats.solvedByMonth} />
      </Section>

      <Section index={3} title="Study plan">
        <ModuleSelector currentSlug={prefs.selectedModuleSlug} onSelect={handleModuleChange} />
        {stats.activePlan && stats.planProgress ? (
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-sm">
              <span className="font-semibold truncate">{stats.activePlan.name}</span>
              <span className="shrink-0 ml-2">
                <span className="font-bold"><Count value={stats.planProgress.solved} /></span>
                <span className="text-theme-muted"> of {stats.planProgress.total}</span>
              </span>
            </div>
            <ProgressBar value={planPct} />
          </div>
        ) : (
          <p className="text-xs text-theme-muted m-0">Pick a plan to see how far through it you are.</p>
        )}
      </Section>

      {attempts.solvedProblems > 0 && (
        <Section index={5} title="Before the first Accepted">
          <AttemptColumns attempts={attempts} />
          <p className="text-xs text-theme-muted m-0">
            {Math.round(attempts.firstTryRate * 100)}% solved on the first submission.
          </p>
        </Section>
      )}

      <Section index={6} title="When you practise" note={peak ? `Most active around ${peak}` : undefined}>
        <HourColumns times={times} />
        <Columns
          values={times.byWeekday}
          labels={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']}
          height="3rem"
          showValues={false}
          ariaLabel="Submissions by day of the week."
        />
      </Section>

      <details>
        <summary className="cursor-pointer text-sm font-semibold text-theme-muted py-1 rounded">
          Verdicts and languages
        </summary>
        <div className="flex flex-col gap-7 pt-4">
      <Section
            index={4}
            title="How submissions end"
            note={<><Count value={stats.totalSubmissions} /> total</>}
          >
            <BarList
              entries={stats.verdicts}
              labelOf={(k) => VERDICT_SHORT[k] ?? k}
              colorOf={(k) => (k === 'Accepted' ? 'var(--color-good)' : tint('var(--color-bad)', 75))}
            />
          </Section>
          <Section index={7} title="Languages">
            <BarList entries={stats.languages.slice(0, 5)} colorOf={() => 'var(--color-muted)'} />
          </Section>
        </div>
      </details>

      <div className="flex items-center justify-between gap-3 pt-1">
        <span className="text-xs text-theme-muted">{formatSynced(prefs.lastBackfill)}</span>
        <button className="btn" onClick={() => void handleRefresh()} disabled={prefs.backfillInProgress}>
          {prefs.backfillInProgress ? 'Syncing…' : 'Sync now'}
        </button>
      </div>
    </div>
  );
}
