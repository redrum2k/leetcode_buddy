import { dayKey } from '@/lib/stats/activity';
import type { Difficulty, Submission } from '@/types';

// The review queue: problems that gave you trouble come back after a few days.
// It is worked out from the stored submissions alone, so there is nothing to
// tick off: solving a problem again on LeetCode moves it along by itself.
//
// - A problem enters the queue once it has at least one failed submission.
//   Problems solved on the first try never appear.
// - Not solved yet, or failed again after the last Accepted: back the next day.
// - Solved: back after 3, 7, 21 and then 60 days. Each later day you get it
//   Accepted again moves it one step along; after the last step it is learned.
// Days are LeetCode (UTC) days, like the calendar and the streak.

const DAY_MS = 86_400_000;

/** Days to wait after an Accepted, by how many times it has been re-solved. */
export const REVIEW_INTERVALS_DAYS = [3, 7, 21, 60] as const;
export const RETRY_AFTER_DAYS = 1;

export type ReviewKind = 'retry' | 'review';

export interface ReviewItem {
  slug: string;
  title: string;
  difficulty: Difficulty;
  topicTags: string[];
  /** retry: not solved, or failed since it was last solved. review: solved, due again. */
  kind: ReviewKind;
  /** Later days it was solved again (0 to REVIEW_INTERVALS_DAYS.length - 1). */
  step: number;
  /** Start of the UTC day it comes due. */
  dueAt: number;
  /** Whole days past due; 0 on the day it comes due, negative before. */
  daysOverdue: number;
  failedAttempts: number;
  lastAttemptAt: number;
  lastAcceptedAt: number | null;
}

export interface ReviewQueue {
  /** Due today or earlier, the most recently due first. */
  due: ReviewItem[];
  /** Not due yet, the soonest first. */
  upcoming: ReviewItem[];
  /** Problems that went through every step. */
  learned: number;
}

function startOfDay(ts: number): number {
  return Math.floor(ts / DAY_MS) * DAY_MS;
}

export function computeReviewQueue(submissions: Submission[], now: number): ReviewQueue {
  const byProblem = new Map<string, Submission[]>();
  for (const s of submissions) {
    const list = byProblem.get(s.problemSlug);
    if (list) list.push(s);
    else byProblem.set(s.problemSlug, [s]);
  }

  const today = startOfDay(now);
  const due: ReviewItem[] = [];
  const upcoming: ReviewItem[] = [];
  let learned = 0;

  for (const [slug, subs] of byProblem) {
    const failed = subs.filter((s) => s.status !== 'Accepted');
    if (failed.length === 0) continue;

    const accepted = subs.filter((s) => s.status === 'Accepted');
    const latest = subs.reduce((a, b) => (b.timestamp > a.timestamp ? b : a));
    const lastAttemptAt = latest.timestamp;
    const lastAcceptedAt = accepted.length > 0 ? Math.max(...accepted.map((s) => s.timestamp)) : null;
    const lastFailedAt = Math.max(...failed.map((s) => s.timestamp));

    const acceptedDays = new Set(accepted.map((s) => dayKey(s.timestamp))).size;
    const step = Math.max(0, acceptedDays - 1);
    const needsRetry = lastAcceptedAt === null || lastFailedAt > lastAcceptedAt;

    let dueAt: number;
    if (needsRetry) {
      dueAt = startOfDay(lastFailedAt) + RETRY_AFTER_DAYS * DAY_MS;
    } else if (step >= REVIEW_INTERVALS_DAYS.length) {
      learned++;
      continue;
    } else {
      dueAt = startOfDay(lastAcceptedAt as number) + REVIEW_INTERVALS_DAYS[step] * DAY_MS;
    }

    const item: ReviewItem = {
      slug,
      title: latest.title,
      difficulty: latest.difficulty,
      topicTags: latest.topicTags,
      kind: needsRetry ? 'retry' : 'review',
      step: Math.min(step, REVIEW_INTERVALS_DAYS.length - 1),
      dueAt,
      daysOverdue: Math.round((today - dueAt) / DAY_MS),
      failedAttempts: failed.length,
      lastAttemptAt,
      lastAcceptedAt,
    };
    (dueAt <= today ? due : upcoming).push(item);
  }

  due.sort((a, b) => b.dueAt - a.dueAt || b.failedAttempts - a.failedAttempts || a.slug.localeCompare(b.slug));
  upcoming.sort((a, b) => a.dueAt - b.dueAt || a.slug.localeCompare(b.slug));
  return { due, upcoming, learned };
}

// ── Reading the queue ─────────────────────────────────────────────────────────

/** How pressing a due item is: due today, a few days late, or long overdue. */
export type Urgency = 'today' | 'late' | 'very-late';

export function urgencyOf(daysOverdue: number): Urgency {
  if (daysOverdue <= 0) return 'today';
  return daysOverdue <= 3 ? 'late' : 'very-late';
}

/** Where a problem stands, used after checking LeetCode for a new Accepted. */
export type ReviewStanding =
  | { state: 'due'; item: ReviewItem }
  | { state: 'scheduled'; item: ReviewItem; inDays: number }
  | { state: 'learned' };

export function standingOf(queue: ReviewQueue, slug: string): ReviewStanding {
  const due = queue.due.find((i) => i.slug === slug);
  if (due) return { state: 'due', item: due };
  const later = queue.upcoming.find((i) => i.slug === slug);
  if (later) return { state: 'scheduled', item: later, inDays: -later.daysOverdue };
  return { state: 'learned' };
}
