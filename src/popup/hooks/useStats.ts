import { useState, useEffect } from 'react';
import { getAllSubmissions, getStudyPlan } from '@/lib/db/repos';
import { computeProblemAreas, type ProblemArea } from '@/lib/scoring/problemAreas';
import { PLAN_PROBLEMS } from '@/lib/studyPlans/data';
import {
  computeStreaks,
  activityCalendar,
  solvedOverTime,
  attemptsBeforeAccepted,
  verdictBreakdown,
  languageBreakdown,
  recentTrend,
  practiceTimes,
  weekdayOf,
  type Streaks,
  type CalendarDay,
  type SolvedPoint,
  type AttemptStats,
  type CountEntry,
  type Trend,
  type PracticeTimes,
} from '@/lib/stats/activity';
import type { Submission, StudyPlan, SubmissionStatus } from '@/types';

export const CALENDAR_WEEKS = 17;
export const TREND_DAYS = 30;

export interface Stats {
  totalSubmissions: number;
  acceptedSubmissions: number;
  acceptanceRate: number;
  easySolved: number;
  mediumSolved: number;
  hardSolved: number;
  problemAreas: ProblemArea[];
  activePlan: StudyPlan | null;
  planProgress: { solved: number; total: number } | null;
  streaks: Streaks;
  calendar: CalendarDay[];
  solvedByMonth: SolvedPoint[];
  attempts: AttemptStats;
  verdicts: CountEntry<SubmissionStatus>[];
  languages: CountEntry[];
  trend: Trend;
  times: PracticeTimes;
}

function countUniqueSolved(
  submissions: Submission[],
  difficulty: Submission['difficulty'],
): number {
  return new Set(
    submissions
      .filter((s) => s.status === 'Accepted' && s.difficulty === difficulty)
      .map((s) => s.problemSlug),
  ).size;
}

/** Days shown in the calendar: whole weeks ending with the current (partial) week. */
export function calendarDays(now: number): number {
  return (CALENDAR_WEEKS - 1) * 7 + weekdayOf(now) + 1; // weekdayOf: 0 = Monday, LeetCode (UTC) days
}

export function useStats(activePlanSlug: string | null, refreshKey = 0) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      // Keep showing the previous numbers while refreshing, so they can count up.
      setLoading((prev) => prev && stats === null);
      const submissions = await getAllSubmissions();
      let plan: StudyPlan | null = null;
      if (activePlanSlug) {
        const hardcoded = PLAN_PROBLEMS[activePlanSlug];
        if (hardcoded) {
          plan = {
            slug: activePlanSlug,
            name: hardcoded.name,
            problemSlugs: hardcoded.slugs as string[],
            lastFetched: 0,
          };
        } else {
          plan = (await getStudyPlan(activePlanSlug)) ?? null;
        }
      }
      if (cancelled) return;

      const now = Date.now();
      const accepted = submissions.filter((s) => s.status === 'Accepted');
      const solvedSlugs = new Set(accepted.map((s) => s.problemSlug));

      setStats({
        totalSubmissions: submissions.length,
        acceptedSubmissions: accepted.length,
        acceptanceRate:
          submissions.length > 0 ? Math.round((accepted.length / submissions.length) * 100) : 0,
        easySolved: countUniqueSolved(submissions, 'Easy'),
        mediumSolved: countUniqueSolved(submissions, 'Medium'),
        hardSolved: countUniqueSolved(submissions, 'Hard'),
        problemAreas: computeProblemAreas(submissions),
        activePlan: plan,
        planProgress: plan
          ? {
              solved: plan.problemSlugs.filter((s) => solvedSlugs.has(s)).length,
              total: plan.problemSlugs.length,
            }
          : null,
        streaks: computeStreaks(submissions, now),
        calendar: activityCalendar(submissions, now, calendarDays(now)),
        solvedByMonth: solvedOverTime(submissions, now),
        attempts: attemptsBeforeAccepted(submissions),
        verdicts: verdictBreakdown(submissions),
        languages: languageBreakdown(submissions),
        trend: recentTrend(submissions, now, TREND_DAYS),
        times: practiceTimes(submissions),
      });
      setError(null);
      setLoading(false);
    }

    load().catch((err: unknown) => {
      if (cancelled) return;
      setError(err instanceof Error ? err.message : String(err));
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [activePlanSlug, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  return { stats, loading, error };
}
