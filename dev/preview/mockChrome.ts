import { getChatSession, upsertChatSession, getChatSessionByProblem } from '@/lib/db/repos';
import { db } from '@/lib/db/schema';
import { computeReviewQueue } from '@/lib/review/queue';
import { OFFER_CODE_MARKER } from '@/lib/ai/systemPrompt';
import type { AppMessage } from '@/lib/messaging';
import type { ChatSession, ProblemContext } from '@/types';

// A small stand-in for the parts of chrome.* the side panel and widget use, plus
// a pretend background: canned sync progress and canned tutor replies. No network.

type Listener = (msg: AppMessage, sender: object, sendResponse: (r?: unknown) => void) => void | boolean;

const CONTEXT: ProblemContext = {
  slug: 'longest-substring-without-repeating-characters',
  title: 'Longest Substring Without Repeating Characters',
  difficulty: 'Medium',
  statement: 'Given a string s, find the length of the longest substring without repeating characters.',
  topicTags: ['Hash Table', 'String', 'Sliding Window'],
  currentCode: 'class Solution:\n    def lengthOfLongestSubstring(self, s: str) -> int:\n        pass',
};

const REPLIES = [
  "Good place to start. Take `abcabcbb` and trace it by hand: when you reach the second `a`, what has to happen to the window you were growing?",
  "You're close. Your window only ever grows. What should the left edge do when the character you just added is already inside the window?",
  "Right, and that gives you $O(n)$, because each character enters and leaves the window at most once. What would you store so you can find the repeated character's position quickly?",
];
const HINTS = [
  '',
  "A nudge: you never need to restart from scratch after a repeat. Which part of the substring you've already checked is still valid?",
  'The approach: this is a **sliding window**. Keep two pointers and a record of what is inside the window, and move the left pointer past the previous copy of a repeated character. What would you use for that record?',
  "Here's the shape of it:\n\n1. Keep `left = 0`, an empty map of character to last index, and `best = 0`.\n2. For each index `right` and character `c`:\n3. If `c` was seen at an index at or after `left`, move `left` to one past it.\n4. Record `c` at `right`, and update `best` with `right - left + 1`.\n\nWhich line would you write first?",
];
const CODE_REPLY =
  "```python\nclass Solution:\n    def lengthOfLongestSubstring(self, s: str) -> int:\n        last_seen = {}\n        left = best = 0\n        for right, c in enumerate(s):\n            # Jump past the previous copy if it is inside the window\n            if c in last_seen and last_seen[c] >= left:\n                left = last_seen[c] + 1\n            last_seen[c] = right\n            best = max(best, right - left + 1)\n        return best\n```\n\nI kept your signature and filled in a sliding window: `left` only ever moves forward, so each character is handled once. Try `abba` by hand to see why the `>= left` check matters.";

export interface MockOptions {
  scenario: string;
  theme: 'auto' | 'light' | 'dark';
  highContrast: boolean;
  fontSize: 'small' | 'medium' | 'large';
}

export function installMockChrome(opts: MockOptions): { emit: (msg: AppMessage) => void } {
  const listeners = new Set<Listener>();
  const storageListeners = new Set<(changes: Record<string, { newValue?: unknown; oldValue?: unknown }>) => void>();
  const firstRun = opts.scenario === 'first-run' || opts.scenario === 'sync-error';
  const local: Record<string, unknown> = {
    theme: opts.theme,
    highContrast: opts.highContrast,
    fontSize: opts.fontSize,
    username: 'preview',
    lastBackfill: firstRun ? null : Date.now() - 12 * 60_000,
    backfillInProgress: false,
    anthropicApiKey: opts.scenario === 'no-key' ? '' : 'preview-key',
    selectedModuleSlug: firstRun || opts.scenario === 'empty' ? null : 'leetcode-75',
  };

  const emit = (msg: AppMessage) => {
    for (const l of [...listeners]) l(msg, {}, () => {});
  };
  const setLocal = (patch: Record<string, unknown>) => {
    const changes: Record<string, { newValue?: unknown; oldValue?: unknown }> = {};
    for (const [k, v] of Object.entries(patch)) {
      changes[k] = { oldValue: local[k], newValue: v };
      local[k] = v;
    }
    for (const l of [...storageListeners]) l(changes);
  };
  const pick = (store: Record<string, unknown>, keys?: string | string[] | null) => {
    if (keys == null) return { ...store };
    const out: Record<string, unknown> = {};
    for (const k of Array.isArray(keys) ? keys : [keys]) if (k in store) out[k] = store[k];
    return out;
  };
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

  async function fakeSync(): Promise<void> {
    setLocal({ backfillInProgress: true });
    emit({ type: 'BG_COMPANION_EVENT', event: { type: 'sync', active: true } });
    for (let n = 0; n <= 60; n += 20) {
      emit({ type: 'BG_BACKFILL_PROGRESS', fetched: n, total: null, phase: 'submissions' });
      await wait(450);
    }
    if (opts.scenario === 'sync-error') {
      setLocal({ backfillInProgress: false });
      emit({ type: 'BG_BACKFILL_PROGRESS', fetched: 0, total: null, phase: 'error', error: 'GraphQL HTTP error: 403 Forbidden.' });
      return;
    }
    for (let n = 0; n <= 22; n += 5) {
      emit({ type: 'BG_BACKFILL_PROGRESS', fetched: n, total: 22, phase: 'problems' });
      await wait(350);
    }
    if (opts.scenario === 'first-run') {
      const { db } = await import('@/lib/db/schema');
      const { sampleSubmissions } = await import('./seed');
      await db.submissions.bulkPut(sampleSubmissions(Date.now()));
    }
    setLocal({ backfillInProgress: false, lastBackfill: Date.now() });
    emit({ type: 'BG_BACKFILL_PROGRESS', fetched: 60, total: 60, phase: 'done' });
  }

  async function streamTo(port: MockPort, session: ChatSession, text: string, after?: () => void): Promise<void> {
    emit({ type: 'BG_COMPANION_EVENT', event: { type: 'ai', active: true } });
    await wait(900);
    if (opts.scenario === 'no-key') {
      port.deliver({ type: 'AI_ERROR', error: 'No API key yet. Open Settings (the gear at the top) and add your Anthropic key.' });
    } else if (opts.scenario === 'ai-error') {
      port.deliver({ type: 'AI_ERROR', error: 'Rate limit reached on your Anthropic account. Wait a moment and try again.' });
    } else {
      for (let i = 0; i < text.length; i += 14) {
        port.deliver({ type: 'AI_CHUNK', chunk: text.slice(i, i + 14) });
        await wait(40);
      }
      session.messages.push({ role: 'assistant', content: text, timestamp: Date.now() });
      await upsertChatSession(session);
      port.deliver({ type: 'AI_DONE' });
      after?.();
    }
    emit({ type: 'BG_COMPANION_EVENT', event: { type: 'ai', active: false } });
  }

  class MockPort {
    private handlers = new Set<(m: unknown) => void>();
    onMessage = { addListener: (h: (m: unknown) => void) => this.handlers.add(h) };
    onDisconnect = { addListener: () => {} };
    disconnect() { this.handlers.clear(); }
    // Real ports serialise messages; copy so the panel never shares objects with the mock.
    deliver(msg: unknown) { for (const h of [...this.handlers]) h(structuredClone(msg)); }
    postMessage(msg: { type: string; sessionId?: string; content?: string; hintLevel?: number; currentSessionId?: string }) {
      void (async () => {
        if (msg.type === 'NEW_CONVERSATION') {
          const s: ChatSession = { id: crypto.randomUUID(), problemSlug: CONTEXT.slug, problemContext: CONTEXT, startedAt: Date.now(), messages: [], hintLevel: 0 };
          await upsertChatSession(s);
          this.deliver({ type: 'SESSION', session: s });
          return;
        }
        const session = await getChatSession(msg.sessionId ?? '');
        if (!session) return this.deliver({ type: 'AI_ERROR', error: 'That conversation no longer exists. Start a new chat.' });
        const replyFor = (content: string) => {
          if (/\b(write|implement|solve)\b.*\b(code|it|solution)\b/i.test(content)) {
            return `I can write it straight into your editor if you'd like.\n${OFFER_CODE_MARKER}`;
          }
          const turn = session.messages.filter((m) => m.role === 'assistant').length;
          return REPLIES[turn % REPLIES.length];
        };
        if (msg.type === 'INIT') {
          this.deliver({ type: 'SESSION', session });
          const last = session.messages[session.messages.length - 1];
          if (last?.role === 'user') await streamTo(this, session, replyFor(last.content));
        }
        if (msg.type === 'SEND') {
          if (typeof msg.hintLevel === 'number') session.hintLevel = msg.hintLevel;
          session.messages.push({ role: 'user', content: msg.content ?? '', timestamp: Date.now() });
          await upsertChatSession(session);
          await streamTo(this, session, typeof msg.hintLevel === 'number' ? HINTS[msg.hintLevel] : replyFor(msg.content ?? ''));
        }
        if (msg.type === 'SEND_COPILOT') {
          session.messages.push({ role: 'user', content: msg.content ?? '', timestamp: Date.now() });
          await upsertChatSession(session);
          await streamTo(this, session, CODE_REPLY, () => {
            setTimeout(() => this.deliver(opts.scenario === 'write-fails'
              ? { type: 'CODE_WRITE_FAILED', reason: 'Could not find the code editor on the page.' }
              : { type: 'CODE_WRITTEN' }), 500);
          });
        }
      })();
    }
  }

  let checks = 0;

  async function handle(msg: AppMessage): Promise<unknown> {
    switch (msg.type) {
      case 'POPUP_GET_CONTEXT':
        return { type: 'BG_CONTEXT', context: opts.scenario === 'no-problem' ? null : CONTEXT };
      case 'POPUP_CHECK_SUBMISSIONS': {
        // Every second check "finds" an Accepted for the first due problem,
        // so both outcomes of the Review tab's Solved button can be seen.
        await new Promise((r) => setTimeout(r, 700));
        if (opts.scenario === 'sync-error') return { type: 'BG_SYNC_RESULT', ok: false, added: 0, error: 'Not signed in to LeetCode' };
        checks++;
        if (checks % 2 === 1) return { type: 'BG_SYNC_RESULT', ok: true, added: 0 };
        const first = computeReviewQueue(await db.submissions.toArray(), Date.now()).due[0];
        if (!first) return { type: 'BG_SYNC_RESULT', ok: true, added: 0 };
        await db.submissions.put({
          id: `check-${checks}`, problemSlug: first.slug, problemId: 0, title: first.title,
          difficulty: first.difficulty, topicTags: first.topicTags, status: 'Accepted',
          language: 'python3', timestamp: Date.now(),
        });
        return { type: 'BG_SYNC_RESULT', ok: true, added: 1 };
      }
      case 'POPUP_TRIGGER_BACKFILL':
        if (!msg.catchUp) void fakeSync(); // a catch-up is silent
        return undefined;
      case 'POPUP_OPEN_CHAT': {
        const ctx = opts.scenario === 'no-problem' ? null : CONTEXT;
        const session: ChatSession =
          (await getChatSessionByProblem(ctx?.slug ?? null)) ??
          { id: crypto.randomUUID(), problemSlug: ctx?.slug ?? null, problemContext: ctx, startedAt: Date.now(), messages: [], hintLevel: 0 };
        session.messages.push({ role: 'user', content: msg.initialMessage, timestamp: Date.now() });
        await upsertChatSession(session);
        return { sessionId: session.id };
      }
      default:
        return undefined;
    }
  }

  const storageArea = (store: Record<string, unknown>, set: (p: Record<string, unknown>) => void) => ({
    get: (keys?: string | string[] | null) => Promise.resolve(pick(store, keys)),
    set: (patch: Record<string, unknown>) => { set(patch); return Promise.resolve(); },
    onChanged: {
      addListener: (l: (c: Record<string, { newValue?: unknown }>) => void) => storageListeners.add(l),
      removeListener: (l: (c: Record<string, { newValue?: unknown }>) => void) => storageListeners.delete(l),
    },
  });
  const session: Record<string, unknown> = {};

  (globalThis as unknown as { chrome: unknown }).chrome = {
    tabs: {
      // The preview has no real tab to steer; it just says where it would go.
      query: async () => [{ id: 1, url: 'https://leetcode.com/problems/two-sum/' }],
      update: async (_id: number, props: { url?: string }) => { console.info('[preview] tab would go to', props.url); },
      create: async (props: { url?: string }) => { console.info('[preview] new tab would open', props.url); },
    },
    storage: {
      local: storageArea(local, setLocal),
      session: storageArea(session, (p) => Object.assign(session, p)),
    },
    runtime: {
      sendMessage: (msg: AppMessage) => handle(msg),
      onMessage: {
        addListener: (l: Listener) => listeners.add(l),
        removeListener: (l: Listener) => listeners.delete(l),
      },
      connect: () => new MockPort(),
    },
  };

  return { emit };
}
