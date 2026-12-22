import type { SubmissionStatus } from '@/types';

// Blink's mood is a pure function of real events. Nothing here is random.

export type Mood =
  | 'idle'
  | 'notice'
  | 'thinking'
  | 'celebrate'
  | 'encourage'
  | 'busy'
  | 'doze'
  | 'streak';

export type CompanionEvent =
  | { type: 'problem'; slug: string; title: string }
  | { type: 'verdict'; status: SubmissionStatus; passed?: number; total?: number }
  | { type: 'ai'; active: boolean }
  | { type: 'sync'; active: boolean }
  | { type: 'streak'; days: number }
  /** The user touched the page after a long pause. */
  | { type: 'activity' }
  /** No input for IDLE_AFTER_MS. */
  | { type: 'idle' };

export interface CompanionState {
  ai: boolean;
  sync: boolean;
  dozing: boolean;
  /** A short-lived mood that sits on top of the ongoing one. */
  flash: { mood: Mood; until: number; line: string } | null;
  lastSlug: string | null;
}

export const INITIAL_STATE: CompanionState = {
  ai: false,
  sync: false,
  dozing: false,
  flash: null,
  lastSlug: null,
};

export const IDLE_AFTER_MS = 5 * 60_000;

const FLASH_MS: Partial<Record<Mood, number>> = {
  notice: 3200,
  celebrate: 5200,
  encourage: 6000,
  streak: 6000,
};

// A stronger moment is not cut short by a weaker one.
const FLASH_RANK: Partial<Record<Mood, number>> = { notice: 1, encourage: 2, celebrate: 2, streak: 3 };

export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100, 200, 365];

export function isStreakMilestone(days: number): boolean {
  return STREAK_MILESTONES.includes(days);
}

export function verdictLine(status: SubmissionStatus, passed?: number, total?: number): string {
  const progress = passed !== undefined && total ? ` ${passed} of ${total} tests passed.` : '';
  switch (status) {
    case 'Accepted':
      return 'Accepted. Lantern is green.';
    case 'Wrong Answer':
      return `Wrong answer.${progress} Want to find the failing case together?`;
    case 'Time Limit Exceeded':
      return `Time limit.${progress} The idea may be right and the complexity too slow.`;
    case 'Memory Limit Exceeded':
      return 'Memory limit. Something is holding on to more than it needs.';
    case 'Runtime Error':
      return `Runtime error.${progress} Usually an index or an empty value. Let's look.`;
    case 'Compile Error':
      return 'Compile error. That one is usually a quick fix.';
    default:
      return 'That one did not pass. Open me if you want a hint.';
  }
}

function flash(state: CompanionState, mood: Mood, line: string, now: number): CompanionState {
  const active = state.flash && state.flash.until > now ? state.flash : null;
  if (active && (FLASH_RANK[active.mood] ?? 0) > (FLASH_RANK[mood] ?? 0)) return state;
  return { ...state, dozing: false, flash: { mood, line, until: now + (FLASH_MS[mood] ?? 3000) } };
}

export function reduce(state: CompanionState, event: CompanionEvent, now: number): CompanionState {
  switch (event.type) {
    case 'problem':
      if (event.slug === state.lastSlug) return state;
      return {
        ...flash(state, 'notice', `New one: ${event.title}. I'm here if you want a hint.`, now),
        lastSlug: event.slug,
      };
    case 'verdict':
      return flash(
        state,
        event.status === 'Accepted' ? 'celebrate' : 'encourage',
        verdictLine(event.status, event.passed, event.total),
        now,
      );
    case 'streak':
      return flash(state, 'streak', `${event.days}-day streak. Keeping the light on.`, now);
    case 'ai':
      return { ...state, ai: event.active, dozing: event.active ? false : state.dozing };
    case 'sync':
      return { ...state, sync: event.active };
    case 'activity':
      return state.dozing ? { ...state, dozing: false } : state;
    case 'idle':
      return state.dozing ? state : { ...state, dozing: true };
  }
}

export function moodOf(state: CompanionState, now: number): Mood {
  if (state.flash && state.flash.until > now) return state.flash.mood;
  if (state.ai) return 'thinking';
  if (state.sync) return 'busy';
  if (state.dozing) return 'doze';
  return 'idle';
}

/** What Blink says for the current mood; empty when there is nothing worth saying. */
export function lineOf(state: CompanionState, now: number): string {
  if (state.flash && state.flash.until > now) return state.flash.line;
  if (state.ai) return 'Thinking…';
  if (state.sync) return 'Syncing your submissions…';
  return '';
}

/** Milliseconds until the current flash ends, or null when none is showing. */
export function flashRemaining(state: CompanionState, now: number): number | null {
  return state.flash && state.flash.until > now ? state.flash.until - now : null;
}
