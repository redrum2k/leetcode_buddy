import { describe, it, expect } from 'vitest';
import {
  INITIAL_STATE,
  reduce,
  moodOf,
  lineOf,
  isStreakMilestone,
  verdictLine,
  type CompanionState,
  type CompanionEvent,
} from '@/companion/mood';

const run = (events: [CompanionEvent, number][], from: CompanionState = INITIAL_STATE) =>
  events.reduce((s, [e, t]) => reduce(s, e, t), from);

describe('companion mood', () => {
  it('is idle with nothing going on', () => {
    expect(moodOf(INITIAL_STATE, 0)).toBe('idle');
    expect(lineOf(INITIAL_STATE, 0)).toBe('');
  });

  it('notices a new problem once, then settles', () => {
    const s = run([[{ type: 'problem', slug: 'two-sum', title: 'Two Sum' }, 1000]]);
    expect(moodOf(s, 1500)).toBe('notice');
    expect(lineOf(s, 1500)).toContain('Two Sum');
    expect(moodOf(s, 60_000)).toBe('idle');
    // The content script reports the same problem twice while the page loads.
    const again = reduce(s, { type: 'problem', slug: 'two-sum', title: 'Two Sum' }, 20_000);
    expect(moodOf(again, 20_100)).toBe('idle');
  });

  it('celebrates Accepted and encourages on a failure', () => {
    expect(moodOf(run([[{ type: 'verdict', status: 'Accepted' }, 0]]), 100)).toBe('celebrate');
    expect(moodOf(run([[{ type: 'verdict', status: 'Time Limit Exceeded' }, 0]]), 100)).toBe('encourage');
  });

  it('thinks while the AI streams and is busy while syncing', () => {
    const s = run([[{ type: 'ai', active: true }, 0]]);
    expect(moodOf(s, 10)).toBe('thinking');
    expect(moodOf(reduce(s, { type: 'ai', active: false }, 20), 30)).toBe('idle');
    expect(moodOf(run([[{ type: 'sync', active: true }, 0]]), 10)).toBe('busy');
  });

  it('shows a verdict over thinking, then returns to thinking', () => {
    const s = run([
      [{ type: 'ai', active: true }, 0],
      [{ type: 'verdict', status: 'Accepted' }, 100],
    ]);
    expect(moodOf(s, 200)).toBe('celebrate');
    expect(moodOf(s, 60_000)).toBe('thinking');
  });

  it('does not let a new problem cut a streak moment short', () => {
    const s = run([
      [{ type: 'streak', days: 7 }, 0],
      [{ type: 'problem', slug: 'a', title: 'A' }, 500],
    ]);
    expect(moodOf(s, 600)).toBe('streak');
  });

  it('dozes when idle and wakes on activity or an event', () => {
    const dozing = run([[{ type: 'idle' }, 0]]);
    expect(moodOf(dozing, 10)).toBe('doze');
    expect(moodOf(reduce(dozing, { type: 'activity' }, 20), 30)).toBe('idle');
    const woken = reduce(dozing, { type: 'verdict', status: 'Wrong Answer' }, 20);
    expect(woken.dozing).toBe(false);
  });

  it('knows the streak milestones', () => {
    expect(isStreakMilestone(7)).toBe(true);
    expect(isStreakMilestone(8)).toBe(false);
  });

  it('mentions test progress when it is known', () => {
    expect(verdictLine('Wrong Answer', 41, 57)).toContain('41 of 57');
    expect(verdictLine('Wrong Answer')).not.toContain('of');
  });
});
