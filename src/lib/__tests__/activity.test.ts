import { describe, it, expect } from 'vitest';
import {
  dayKey,
  computeStreaks,
  activityCalendar,
  solvedOverTime,
  attemptsBeforeAccepted,
  verdictBreakdown,
  languageBreakdown,
  topicProgress,
  recentTrend,
  practiceTimes,
} from '../stats/activity';
import type { Submission } from '@/types';

let nextId = 0;
const make = (overrides: Partial<Submission>): Submission => ({
  id: String(nextId++),
  problemSlug: 'two-sum',
  problemId: 1,
  title: 'Two Sum',
  difficulty: 'Medium',
  topicTags: ['array'],
  status: 'Wrong Answer',
  language: 'python3',
  timestamp: 0,
  ...overrides,
});

// Local-time helper so the tests pass in any time zone.
// Days are LeetCode (UTC) days, so test times are given in UTC.
const at = (y: number, m: number, d: number, h = 12) => Date.UTC(y, m - 1, d, h);
const NOW = at(2026, 3, 15, 18);

describe('dayKey', () => {
  it('formats the local calendar day', () => {
    expect(dayKey(at(2026, 3, 5, 23))).toBe('2026-03-05');
  });
});

describe('computeStreaks', () => {
  it('counts LeetCode (UTC) days, so evening-then-morning submissions leave no gap', () => {
    // Someone in New York (UTC-5): Mon 8pm, Wed 9am, Wed 8pm, Fri 9am local.
    // Locally Tuesday and Thursday are empty; in UTC every day Tue..Fri has one.
    const subs = [
      make({ timestamp: Date.UTC(2026, 2, 10, 1) }), // Tue 01:00 UTC = Mon 8pm local
      make({ timestamp: Date.UTC(2026, 2, 11, 14) }), // Wed 14:00 UTC = Wed 9am local
      make({ timestamp: Date.UTC(2026, 2, 12, 1) }), // Thu 01:00 UTC = Wed 8pm local
      make({ timestamp: Date.UTC(2026, 2, 13, 14) }), // Fri 14:00 UTC = Fri 9am local
    ];
    const r = computeStreaks(subs, Date.UTC(2026, 2, 13, 20));
    expect(r).toEqual({ current: 4, longest: 4, practisedToday: true });
    const cal = activityCalendar(subs, Date.UTC(2026, 2, 13, 20), 4);
    expect(cal.map((d) => d.date)).toEqual(['2026-03-10', '2026-03-11', '2026-03-12', '2026-03-13']);
    expect(cal.every((d) => d.submissions === 1)).toBe(true);
  });

  it('is zero with no submissions', () => {
    expect(computeStreaks([], NOW)).toEqual({ current: 0, longest: 0, practisedToday: false });
  });

  it('counts consecutive days ending today', () => {
    const subs = [15, 14, 13].map((d) => make({ timestamp: at(2026, 3, d) }));
    expect(computeStreaks(subs, NOW)).toEqual({ current: 3, longest: 3, practisedToday: true });
  });

  it('keeps the streak alive when today has no submission yet', () => {
    const subs = [14, 13].map((d) => make({ timestamp: at(2026, 3, d) }));
    expect(computeStreaks(subs, NOW)).toMatchObject({ current: 2, practisedToday: false });
  });

  it('breaks the current streak after a missed day', () => {
    const subs = [13, 12, 11, 10].map((d) => make({ timestamp: at(2026, 3, d) }));
    expect(computeStreaks(subs, NOW)).toMatchObject({ current: 0, longest: 4 });
  });

  it('counts failed submissions as practice and several per day once', () => {
    const subs = [
      make({ timestamp: at(2026, 3, 15, 9) }),
      make({ timestamp: at(2026, 3, 15, 10), status: 'Accepted' }),
    ];
    expect(computeStreaks(subs, NOW).current).toBe(1);
  });

  it('finds the longest run across a month boundary', () => {
    const subs = [
      make({ timestamp: at(2026, 1, 30) }),
      make({ timestamp: at(2026, 1, 31) }),
      make({ timestamp: at(2026, 2, 1) }),
      make({ timestamp: at(2026, 2, 10) }),
    ];
    expect(computeStreaks(subs, NOW).longest).toBe(3);
  });
});

describe('activityCalendar', () => {
  it('returns one entry per day, oldest first, ending today', () => {
    const cal = activityCalendar(
      [make({ timestamp: at(2026, 3, 14), status: 'Accepted' }), make({ timestamp: at(2026, 3, 14) })],
      NOW,
      3,
    );
    expect(cal).toEqual([
      { date: '2026-03-13', submissions: 0, accepted: 0 },
      { date: '2026-03-14', submissions: 2, accepted: 1 },
      { date: '2026-03-15', submissions: 0, accepted: 0 },
    ]);
  });
});

describe('solvedOverTime', () => {
  it('is empty when nothing is solved', () => {
    expect(solvedOverTime([make({})], NOW)).toEqual([]);
  });

  it('counts each problem once, in the month it was first solved, and fills gaps', () => {
    const subs = [
      make({ problemSlug: 'a', status: 'Accepted', timestamp: at(2026, 1, 10) }),
      make({ problemSlug: 'a', status: 'Accepted', timestamp: at(2026, 3, 1) }),
      make({ problemSlug: 'b', status: 'Accepted', timestamp: at(2026, 3, 2) }),
    ];
    expect(solvedOverTime(subs, NOW)).toEqual([
      { month: '2026-01', newlySolved: 1, cumulative: 1 },
      { month: '2026-02', newlySolved: 0, cumulative: 1 },
      { month: '2026-03', newlySolved: 1, cumulative: 2 },
    ]);
  });
});

describe('attemptsBeforeAccepted', () => {
  it('counts only failures before the first Accepted', () => {
    const subs = [
      make({ problemSlug: 'a', timestamp: 1 }),
      make({ problemSlug: 'a', timestamp: 2, status: 'Time Limit Exceeded' }),
      make({ problemSlug: 'a', timestamp: 3, status: 'Accepted' }),
      make({ problemSlug: 'a', timestamp: 4 }), // after solving: ignored
      make({ problemSlug: 'b', timestamp: 5, status: 'Accepted' }),
      make({ problemSlug: 'c', timestamp: 6 }), // never solved: ignored
    ];
    const r = attemptsBeforeAccepted(subs);
    expect(r.solvedProblems).toBe(2);
    expect(r.firstTry).toBe(1);
    expect(r.firstTryRate).toBe(0.5);
    expect(r.buckets).toEqual([1, 0, 1, 0]);
    expect(r.medianFailedBeforeAccepted).toBe(1);
  });

  it('puts three or more failures in the last bucket', () => {
    const subs = [
      ...[1, 2, 3, 4, 5].map((t) => make({ problemSlug: 'a', timestamp: t })),
      make({ problemSlug: 'a', timestamp: 6, status: 'Accepted' }),
    ];
    expect(attemptsBeforeAccepted(subs).buckets).toEqual([0, 0, 0, 1]);
  });

  it('handles no solved problems', () => {
    expect(attemptsBeforeAccepted([])).toMatchObject({ solvedProblems: 0, firstTryRate: 0 });
  });
});

describe('breakdowns', () => {
  const subs = [
    make({ status: 'Accepted', language: 'python3' }),
    make({ status: 'Wrong Answer', language: 'python3' }),
    make({ status: 'Wrong Answer', language: 'cpp' }),
    make({ status: 'Time Limit Exceeded', language: 'python3' }),
  ];

  it('ranks verdicts with shares', () => {
    const r = verdictBreakdown(subs);
    expect(r[0]).toEqual({ key: 'Wrong Answer', count: 2, share: 0.5 });
    expect(r).toHaveLength(3);
  });

  it('ranks languages', () => {
    expect(languageBreakdown(subs).map((e) => [e.key, e.count])).toEqual([
      ['python3', 3],
      ['cpp', 1],
    ]);
  });
});

describe('topicProgress', () => {
  it('counts distinct attempted and solved problems per topic', () => {
    const subs = [
      make({ problemSlug: 'a', topicTags: ['array', 'hash-table'], status: 'Accepted' }),
      make({ problemSlug: 'a', topicTags: ['array', 'hash-table'] }),
      make({ problemSlug: 'b', topicTags: ['array'] }),
    ];
    const r = topicProgress(subs);
    expect(r[0]).toEqual({ topic: 'array', attempted: 2, solved: 1, submissions: 3, acceptanceRate: 1 / 3 });
    expect(r[1]).toMatchObject({ topic: 'hash-table', attempted: 1, solved: 1 });
  });
});

describe('recentTrend', () => {
  it('compares the last period with the one before', () => {
    const subs = [
      make({ problemSlug: 'a', status: 'Accepted', timestamp: at(2026, 3, 14) }),
      make({ problemSlug: 'b', timestamp: at(2026, 3, 13) }),
      make({ problemSlug: 'a', status: 'Accepted', timestamp: at(2026, 3, 5) }),
      make({ problemSlug: 'c', timestamp: at(2026, 1, 1) }),
    ];
    const r = recentTrend(subs, NOW, 7);
    expect(r.current).toEqual({
      submissions: 2,
      accepted: 1,
      acceptanceRate: 0.5,
      newlySolved: 0, // "a" was first solved in the previous period
      practiceDays: 2,
    });
    expect(r.previous).toMatchObject({ submissions: 1, accepted: 1, newlySolved: 1 });
  });

  it('reports a null rate for an empty period', () => {
    expect(recentTrend([], NOW, 30).current.acceptanceRate).toBeNull();
  });
});

describe('practiceTimes', () => {
  it('buckets by local hour and Monday-first weekday', () => {
    // 2026-03-15 is a Sunday, 2026-03-16 a Monday.
    // This one stat is about your own clock, so it uses local time.
    const local = (y: number, m: number, d: number, h: number) => new Date(y, m - 1, d, h).getTime();
    const subs = [
      make({ timestamp: local(2026, 3, 15, 21) }),
      make({ timestamp: local(2026, 3, 16, 21) }),
      make({ timestamp: local(2026, 3, 16, 7) }),
    ];
    const r = practiceTimes(subs);
    expect(r.byHour[21]).toBe(2);
    expect(r.byHour[7]).toBe(1);
    expect(r.byWeekday[0]).toBe(2);
    expect(r.byWeekday[6]).toBe(1);
    expect(r.peakHour).toBe(21);
  });

  it('has no peak hour without data', () => {
    expect(practiceTimes([]).peakHour).toBeNull();
  });
});
