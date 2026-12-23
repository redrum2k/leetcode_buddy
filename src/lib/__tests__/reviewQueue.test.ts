import { describe, expect, it } from 'vitest';
import { computeReviewQueue, standingOf, urgencyOf } from '@/lib/review/queue';
import type { Submission, SubmissionStatus } from '@/types';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 23, 15, 0);
let nextId = 1;

/** A submission `daysAgo` UTC days back, at `hour` UTC. */
function sub(slug: string, status: SubmissionStatus, daysAgo: number, hour = 12): Submission {
  return {
    id: String(nextId++),
    problemSlug: slug,
    problemId: 1,
    title: slug,
    difficulty: 'Medium',
    topicTags: ['array'],
    status,
    language: 'python3',
    timestamp: Date.UTC(2026, 11, 23, hour) - daysAgo * DAY,
  };
}

const slugs = (items: { slug: string }[]) => items.map((i) => i.slug);

describe('computeReviewQueue', () => {
  it('leaves out problems solved on the first try', () => {
    const q = computeReviewQueue([sub('a', 'Accepted', 30)], NOW);
    expect(q).toEqual({ due: [], upcoming: [], learned: 0 });
  });

  it('brings back an unsolved problem the day after the last attempt', () => {
    const today = computeReviewQueue([sub('a', 'Wrong Answer', 0, 9)], NOW);
    expect(slugs(today.upcoming)).toEqual(['a']);
    const next = computeReviewQueue([sub('a', 'Wrong Answer', 1)], NOW);
    expect(next.due[0]).toMatchObject({ slug: 'a', kind: 'retry', daysOverdue: 0, lastAcceptedAt: null });
  });

  it('brings back a solved problem 3 days after it was solved', () => {
    const subs = (d: number) => [sub('a', 'Wrong Answer', d, 10), sub('a', 'Accepted', d, 11)];
    expect(slugs(computeReviewQueue(subs(2), NOW).upcoming)).toEqual(['a']);
    expect(computeReviewQueue(subs(3), NOW).due[0]).toMatchObject({ kind: 'review', step: 0, daysOverdue: 0, failedAttempts: 1 });
    expect(computeReviewQueue(subs(5), NOW).due[0].daysOverdue).toBe(2);
  });

  it('moves one step along for each later day it is solved again', () => {
    const base = [sub('a', 'Wrong Answer', 20, 10), sub('a', 'Accepted', 20, 11)];
    // Solved again 6 days ago: the next gap is 7 days, so it is not due yet.
    const q = computeReviewQueue([...base, sub('a', 'Accepted', 6)], NOW);
    expect(q.upcoming[0]).toMatchObject({ step: 1, daysOverdue: -1 });
    // Two Accepted on the same day count once.
    const same = computeReviewQueue([...base, sub('a', 'Accepted', 20, 13)], NOW);
    expect(same.due[0].step).toBe(0);
  });

  it('counts a problem as learned after every step', () => {
    const subs = [
      sub('a', 'Wrong Answer', 200, 10),
      ...[200, 190, 180, 150, 80].map((d) => sub('a', 'Accepted', d)),
    ];
    expect(computeReviewQueue(subs, NOW)).toEqual({ due: [], upcoming: [], learned: 1 });
  });

  it('asks for a retry when a solved problem fails again later', () => {
    const q = computeReviewQueue(
      [sub('a', 'Wrong Answer', 40, 10), sub('a', 'Accepted', 40, 11), sub('a', 'Time Limit Exceeded', 2)],
      NOW,
    );
    expect(q.due[0]).toMatchObject({ kind: 'retry', daysOverdue: 1, failedAttempts: 2 });
  });

  it('lists the most recently due first, and upcoming soonest first', () => {
    const q = computeReviewQueue(
      [
        sub('old', 'Wrong Answer', 90),
        sub('recent', 'Wrong Answer', 2),
        sub('soon', 'Wrong Answer', 1, 9), sub('soon', 'Accepted', 1, 10),
        sub('later', 'Wrong Answer', 0, 9), sub('later', 'Accepted', 0, 10),
      ],
      NOW,
    );
    expect(slugs(q.due)).toEqual(['recent', 'old']);
    expect(slugs(q.upcoming)).toEqual(['soon', 'later']);
  });
});

describe('urgencyOf', () => {
  it('grades how late an item is', () => {
    expect([0, 1, 3, 4, 40].map(urgencyOf)).toEqual(['today', 'late', 'late', 'very-late', 'very-late']);
  });
});

describe('standingOf', () => {
  const failedThenSolved = [sub('a', 'Wrong Answer', 5, 10), sub('a', 'Accepted', 5, 11)];

  it('is still due until there is a new Accepted', () => {
    expect(standingOf(computeReviewQueue(failedThenSolved, NOW), 'a').state).toBe('due');
  });

  it('is scheduled for the next round once it is solved again', () => {
    const q = computeReviewQueue([...failedThenSolved, sub('a', 'Accepted', 0, 14)], NOW);
    expect(standingOf(q, 'a')).toMatchObject({ state: 'scheduled', inDays: 7 });
  });

  it('is scheduled after an unsolved problem gets its first Accepted', () => {
    const q = computeReviewQueue([sub('b', 'Wrong Answer', 2), sub('b', 'Accepted', 0, 14)], NOW);
    expect(standingOf(q, 'b')).toMatchObject({ state: 'scheduled', inDays: 3 });
  });

  it('is learned after the last round', () => {
    const subs = [sub('c', 'Wrong Answer', 200, 10), ...[200, 190, 180, 150, 0].map((d) => sub('c', 'Accepted', d))];
    expect(standingOf(computeReviewQueue(subs, NOW), 'c')).toEqual({ state: 'learned' });
  });
});
