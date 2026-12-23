import type { Submission, SubmissionStatus } from '@/types';

// Pure aggregations over stored submissions. Everything here is derived from
// fields we actually store (timestamp, status, language, topicTags, problemSlug);
// nothing is estimated.
//
// Days are UTC days, because that is how LeetCode draws its own calendar and
// counts its streak: its day rolls over at 00:00 UTC wherever you are. Counting
// local days instead shows gaps LeetCode does not (an evening submission and the
// next morning's can land on the same local day, leaving the one between empty).
// Only practiceTimes() uses local time, since "when do I practise" is about your clock.

const DAY_MS = 86_400_000;

/** LeetCode's calendar day (UTC) as YYYY-MM-DD. */
export function dayKey(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

function startOfDay(ts: number): number {
  return Math.floor(ts / DAY_MS) * DAY_MS;
}

/** Moves by whole UTC days (UTC has no daylight saving, so a day is always 24 h). */
function addDays(ts: number, days: number): number {
  return ts + days * DAY_MS;
}

/** Monday-based weekday (0 = Monday) of the UTC day containing `ts`. */
export function weekdayOf(ts: number): number {
  return (new Date(ts).getUTCDay() + 6) % 7;
}

/** The next moment LeetCode's day rolls over (00:00 UTC), as a timestamp. */
export function nextDayStart(now: number): number {
  return startOfDay(now) + DAY_MS;
}

// ── Streaks ───────────────────────────────────────────────────────────────────

export interface Streaks {
  /** Consecutive practice days ending today, or yesterday if nothing yet today. */
  current: number;
  longest: number;
  practisedToday: boolean;
}

/** A practice day is any UTC day with at least one submission, accepted or not. */
export function computeStreaks(submissions: Submission[], now: number): Streaks {
  const days = new Set(submissions.map((s) => dayKey(s.timestamp)));
  if (days.size === 0) return { current: 0, longest: 0, practisedToday: false };

  const practisedToday = days.has(dayKey(now));
  let cursor = practisedToday ? startOfDay(now) : addDays(startOfDay(now), -1);
  let current = 0;
  while (days.has(dayKey(cursor))) {
    current++;
    cursor = addDays(cursor, -1);
  }

  const sorted = [...days].sort();
  let longest = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = Date.parse(`${sorted[i - 1]}T00:00:00Z`);
    run = dayKey(addDays(prev, 1)) === sorted[i] ? run + 1 : 1;
    if (run > longest) longest = run;
  }
  return { current, longest, practisedToday };
}

// ── Activity calendar ─────────────────────────────────────────────────────────

export interface CalendarDay {
  date: string;
  submissions: number;
  accepted: number;
}

/** One entry per day for the last `days` days, oldest first, ending today. */
export function activityCalendar(submissions: Submission[], now: number, days: number): CalendarDay[] {
  const byDay = new Map<string, CalendarDay>();
  for (const s of submissions) {
    const key = dayKey(s.timestamp);
    const entry = byDay.get(key) ?? { date: key, submissions: 0, accepted: 0 };
    entry.submissions++;
    if (s.status === 'Accepted') entry.accepted++;
    byDay.set(key, entry);
  }
  const out: CalendarDay[] = [];
  const today = startOfDay(now);
  for (let i = days - 1; i >= 0; i--) {
    const key = dayKey(addDays(today, -i));
    out.push(byDay.get(key) ?? { date: key, submissions: 0, accepted: 0 });
  }
  return out;
}

// ── Solved over time ──────────────────────────────────────────────────────────

/** Timestamp of the first Accepted submission per problem. */
export function firstAcceptedBySlug(submissions: Submission[]): Map<string, number> {
  const first = new Map<string, number>();
  for (const s of submissions) {
    if (s.status !== 'Accepted') continue;
    const prev = first.get(s.problemSlug);
    if (prev === undefined || s.timestamp < prev) first.set(s.problemSlug, s.timestamp);
  }
  return first;
}

export interface SolvedPoint {
  /** First day of the month, YYYY-MM. */
  month: string;
  newlySolved: number;
  cumulative: number;
}

/** Problems first solved per month, with a running total. Months with none are included. */
export function solvedOverTime(submissions: Submission[], now: number): SolvedPoint[] {
  const firsts = [...firstAcceptedBySlug(submissions).values()].sort((a, b) => a - b);
  if (firsts.length === 0) return [];
  const monthKey = (ts: number) => dayKey(ts).slice(0, 7);
  const counts = new Map<string, number>();
  for (const ts of firsts) counts.set(monthKey(ts), (counts.get(monthKey(ts)) ?? 0) + 1);

  const out: SolvedPoint[] = [];
  const cursor = new Date(firsts[0]);
  cursor.setUTCDate(1);
  cursor.setUTCHours(0, 0, 0, 0);
  const last = monthKey(now);
  let cumulative = 0;
  for (;;) {
    const key = monthKey(cursor.getTime());
    const newlySolved = counts.get(key) ?? 0;
    cumulative += newlySolved;
    out.push({ month: key, newlySolved, cumulative });
    if (key >= last) break;
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return out;
}

// ── Attempts before first Accepted ────────────────────────────────────────────

export interface AttemptStats {
  solvedProblems: number;
  /** Solved with no failed submission before the first Accepted. */
  firstTry: number;
  firstTryRate: number;
  /** Median number of failed submissions before the first Accepted. */
  medianFailedBeforeAccepted: number;
  /** Index = failed submissions before first Accepted; last bucket is "3 or more". */
  buckets: [number, number, number, number];
}

/**
 * Counts failed submissions that came before each problem's first Accepted.
 * Only real submissions are counted: LeetCode "Run" attempts are not stored.
 */
export function attemptsBeforeAccepted(submissions: Submission[]): AttemptStats {
  const first = firstAcceptedBySlug(submissions);
  const failedBefore = new Map<string, number>();
  for (const slug of first.keys()) failedBefore.set(slug, 0);
  for (const s of submissions) {
    const acceptedAt = first.get(s.problemSlug);
    if (acceptedAt === undefined || s.status === 'Accepted' || s.timestamp >= acceptedAt) continue;
    failedBefore.set(s.problemSlug, failedBefore.get(s.problemSlug)! + 1);
  }
  const counts = [...failedBefore.values()].sort((a, b) => a - b);
  const buckets: [number, number, number, number] = [0, 0, 0, 0];
  for (const c of counts) buckets[Math.min(c, 3)]++;
  const n = counts.length;
  const median = n === 0 ? 0 : n % 2 ? counts[(n - 1) / 2] : (counts[n / 2 - 1] + counts[n / 2]) / 2;
  return {
    solvedProblems: n,
    firstTry: buckets[0],
    firstTryRate: n === 0 ? 0 : buckets[0] / n,
    medianFailedBeforeAccepted: median,
    buckets,
  };
}

// ── Breakdowns ────────────────────────────────────────────────────────────────

export interface CountEntry<K extends string = string> {
  key: K;
  count: number;
  share: number;
}

function toEntries<K extends string>(counts: Map<K, number>): CountEntry<K>[] {
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count, share: total === 0 ? 0 : count / total }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

/** Submissions by verdict, most frequent first. */
export function verdictBreakdown(submissions: Submission[]): CountEntry<SubmissionStatus>[] {
  const counts = new Map<SubmissionStatus, number>();
  for (const s of submissions) counts.set(s.status, (counts.get(s.status) ?? 0) + 1);
  return toEntries(counts);
}

/** Submissions by language, most used first. */
export function languageBreakdown(submissions: Submission[]): CountEntry[] {
  const counts = new Map<string, number>();
  for (const s of submissions) counts.set(s.language, (counts.get(s.language) ?? 0) + 1);
  return toEntries(counts);
}

// ── Per-topic progress ────────────────────────────────────────────────────────

export interface TopicProgress {
  topic: string;
  /** Distinct problems with at least one submission. */
  attempted: number;
  /** Distinct problems with at least one Accepted. */
  solved: number;
  submissions: number;
  acceptanceRate: number;
}

/**
 * Progress per topic among problems the user has tried. We do not store how many
 * problems LeetCode has in each topic, so this is "solved of attempted", not
 * "solved of all".
 */
export function topicProgress(submissions: Submission[]): TopicProgress[] {
  const byTopic = new Map<
    string,
    { attempted: Set<string>; solved: Set<string>; submissions: number; accepted: number }
  >();
  for (const s of submissions) {
    for (const topic of s.topicTags) {
      let e = byTopic.get(topic);
      if (!e) byTopic.set(topic, (e = { attempted: new Set(), solved: new Set(), submissions: 0, accepted: 0 }));
      e.attempted.add(s.problemSlug);
      e.submissions++;
      if (s.status === 'Accepted') {
        e.solved.add(s.problemSlug);
        e.accepted++;
      }
    }
  }
  return [...byTopic.entries()]
    .map(([topic, e]) => ({
      topic,
      attempted: e.attempted.size,
      solved: e.solved.size,
      submissions: e.submissions,
      acceptanceRate: e.accepted / e.submissions,
    }))
    .sort((a, b) => b.attempted - a.attempted || a.topic.localeCompare(b.topic));
}

// ── Recent trend ──────────────────────────────────────────────────────────────

export interface PeriodSummary {
  submissions: number;
  accepted: number;
  /** null when there were no submissions in the period. */
  acceptanceRate: number | null;
  newlySolved: number;
  practiceDays: number;
}

export interface Trend {
  days: number;
  current: PeriodSummary;
  previous: PeriodSummary;
}

/** The last `days` days (ending now) against the `days` days before that. */
export function recentTrend(submissions: Submission[], now: number, days: number): Trend {
  const first = firstAcceptedBySlug(submissions);
  const summarise = (from: number, to: number): PeriodSummary => {
    const inRange = submissions.filter((s) => s.timestamp > from && s.timestamp <= to);
    const accepted = inRange.filter((s) => s.status === 'Accepted').length;
    return {
      submissions: inRange.length,
      accepted,
      acceptanceRate: inRange.length === 0 ? null : accepted / inRange.length,
      newlySolved: [...first.values()].filter((ts) => ts > from && ts <= to).length,
      practiceDays: new Set(inRange.map((s) => dayKey(s.timestamp))).size,
    };
  };
  const span = days * DAY_MS;
  return {
    days,
    current: summarise(now - span, now),
    previous: summarise(now - 2 * span, now - span),
  };
}

// ── When do I practise ────────────────────────────────────────────────────────

export interface PracticeTimes {
  /** Submissions per local hour, index 0–23. */
  byHour: number[];
  /** Submissions per weekday, index 0 = Monday. */
  byWeekday: number[];
  /** Hour with the most submissions, or null with no data. */
  peakHour: number | null;
}

export function practiceTimes(submissions: Submission[]): PracticeTimes {
  const byHour = new Array<number>(24).fill(0);
  const byWeekday = new Array<number>(7).fill(0);
  for (const s of submissions) {
    const d = new Date(s.timestamp);
    byHour[d.getHours()]++;
    byWeekday[(d.getDay() + 6) % 7]++;
  }
  const max = Math.max(...byHour);
  return { byHour, byWeekday, peakHour: max === 0 ? null : byHour.indexOf(max) };
}
