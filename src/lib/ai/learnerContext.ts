import { computeProblemAreas } from '@/lib/scoring/problemAreas';
import type { Submission, SubmissionResult } from '@/types';

// Turns stored history into the short plain-text notes the tutor prompt receives.
// Pure functions: the background passes in what it read from the database.

export const MAX_HINT_LEVEL = 3;

const HINT_TEXT = [
  'Level 0, no hint requested. Questions and observations only.',
  'Level 1, nudge. The student asked for a first hint.',
  'Level 2, approach. The student asked for a second hint: you may name the technique.',
  'Level 3, pseudocode. The student asked for the third hint: you may outline the steps.',
];

export function describeHintLevel(level: number | undefined): string {
  return HINT_TEXT[Math.min(MAX_HINT_LEVEL, Math.max(0, level ?? 0))];
}

/** What the student's message says when they press the hint button. */
export function hintRequestText(level: number): string {
  if (level <= 1) return 'Can I have a hint?';
  if (level === 2) return 'I need a bigger hint. What approach should I be looking at?';
  return 'I am still stuck. Can you walk me through the steps in pseudocode?';
}

const tagKey = (t: string) => t.trim().toLowerCase().replace(/\s+/g, '-');
const pretty = (t: string) => t.replace(/-/g, ' ');

/** The student's weakest topics, and whether this problem touches any of them. */
export function describeLearner(submissions: Submission[], problemTags: string[]): string {
  if (submissions.length === 0) return 'No submission history synced yet.';
  const weak = computeProblemAreas(submissions).slice(0, 5);
  if (weak.length === 0) return 'No failed submissions on record.';
  const here = new Set(problemTags.map(tagKey));
  const overlap = weak.filter((a) => here.has(tagKey(a.topic))).map((a) => pretty(a.topic));
  const list = weak.map((a) => pretty(a.topic)).join(', ');
  return overlap.length > 0
    ? `Their weakest topics are ${list}. This problem involves ${overlap.join(' and ')}, which they find hard.`
    : `Their weakest topics are ${list}. None of them is central to this problem.`;
}

function ago(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} minute${min === 1 ? '' : 's'} ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

/** Earlier submissions to this problem, summarised by verdict. */
export function describeAttempts(forProblem: Submission[], now: number): string {
  if (forProblem.length === 0) return 'None. This looks like their first go at it.';
  const counts = new Map<string, number>();
  for (const s of forProblem) counts.set(s.status, (counts.get(s.status) ?? 0) + 1);
  const parts = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`);
  const latest = forProblem.reduce((a, b) => (b.timestamp > a.timestamp ? b : a));
  const solved = counts.has('Accepted') ? 'They have had it accepted before.' : 'Not accepted yet.';
  return `${forProblem.length} submission${forProblem.length === 1 ? '' : 's'}: ${parts.join(', ')}. Most recent: ${latest.status} in ${latest.language}, ${ago(now - latest.timestamp)}. ${solved}`;
}

export interface LatestVerdict {
  slug: string;
  result: SubmissionResult;
  at: number;
}

const RECENT_MS = 30 * 60_000;

/** The submission the student just made, if it was for this problem and recent. */
export function describeLatest(latest: LatestVerdict | null, slug: string | null, now: number): string {
  if (!latest || latest.slug !== slug || now - latest.at > RECENT_MS) return 'None in this session.';
  const r = latest.result;
  const tests = r.passed !== undefined && r.total ? `, ${r.passed} of ${r.total} tests passed` : '';
  const perf = r.status === 'Accepted' && r.runtime ? `, runtime ${r.runtime}` : '';
  return `${r.status} ${ago(now - latest.at)} (${r.language}${tests}${perf}).`;
}
