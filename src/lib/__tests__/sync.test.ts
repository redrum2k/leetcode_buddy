import { describe, expect, it } from 'vitest';
import { CATCH_UP_AFTER_MS, catchUpDue, nextNightlySync, takeUnknown } from '@/lib/sync';

describe('takeUnknown', () => {
  const known = new Set(['3', '2', '1']);
  it('keeps only submissions that are not stored yet', () => {
    const { fresh, reachedKnown } = takeUnknown([{ id: '5' }, { id: '4' }, { id: '3' }], known);
    expect(fresh.map((s) => s.id)).toEqual(['5', '4']);
    expect(reachedKnown).toBe(false);
  });
  it('stops at a page with nothing new', () => {
    expect(takeUnknown([{ id: '3' }, { id: '2' }], known)).toEqual({ fresh: [], reachedKnown: true });
  });
});

describe('catchUpDue', () => {
  const now = 1_800_000_000_000;
  it('waits for the first full sync', () => {
    expect(catchUpDue(null, now)).toBe(false);
  });
  it('is due once the last sync is old enough', () => {
    expect(catchUpDue(now - CATCH_UP_AFTER_MS + 1, now)).toBe(false);
    expect(catchUpDue(now - CATCH_UP_AFTER_MS, now)).toBe(true);
  });
});

describe('nextNightlySync', () => {
  it('is five past the next local midnight', () => {
    const next = new Date(nextNightlySync(new Date(2026, 11, 23, 14, 30).getTime()));
    expect([next.getFullYear(), next.getMonth(), next.getDate(), next.getHours(), next.getMinutes()]).toEqual([2026, 11, 24, 0, 5]);
  });
  it('moves to the following night once this one has passed', () => {
    const next = new Date(nextNightlySync(new Date(2026, 11, 31, 0, 6).getTime()));
    expect([next.getFullYear(), next.getMonth(), next.getDate()]).toEqual([2027, 0, 1]);
  });
});
