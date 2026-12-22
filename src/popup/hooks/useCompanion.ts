import { useEffect, useReducer, useRef, useState } from 'react';
import { addMessageListener } from '@/lib/messaging';
import {
  INITIAL_STATE,
  reduce,
  moodOf,
  lineOf,
  flashRemaining,
  type CompanionEvent,
  type Mood,
} from '@/companion/mood';

/**
 * Blink's mood in the side panel, driven by the same events as the page widget:
 * verdicts, streaks, AI streaming, syncing, a new problem, and the page going quiet.
 */
export function useCompanion(syncing: boolean): { mood: Mood; line: string; celebrateKey: number } {
  const [state, dispatch] = useReducer(
    (s: typeof INITIAL_STATE, e: CompanionEvent) => reduce(s, e, Date.now()),
    INITIAL_STATE,
  );
  const [, force] = useState(0);
  const [celebrateKey, setCelebrateKey] = useState(0);

  useEffect(() => {
    const offEvent = addMessageListener('BG_COMPANION_EVENT', (msg) => {
      dispatch(msg.event);
      if (msg.event.type === 'verdict' && msg.event.status === 'Accepted') setCelebrateKey((k) => k + 1);
    });
    const offContext = addMessageListener('BG_CONTEXT_UPDATED', (msg) => {
      if (msg.context) dispatch({ type: 'problem', slug: msg.context.slug, title: msg.context.title });
    });
    return () => {
      offEvent();
      offContext();
    };
  }, []);

  useEffect(() => {
    dispatch({ type: 'sync', active: syncing });
  }, [syncing]);

  // Re-render when a short-lived mood runs out.
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const now = Date.now();
  const remaining = flashRemaining(state, now);
  useEffect(() => {
    clearTimeout(timer.current);
    if (remaining !== null) timer.current = setTimeout(() => force((n) => n + 1), remaining + 20);
    return () => clearTimeout(timer.current);
  }, [state, remaining]);

  return { mood: moodOf(state, now), line: lineOf(state, now), celebrateKey };
}
