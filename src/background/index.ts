import {
  addMessageListener,
  type BgBackfillProgressMsg,
  type BgCompanionEventMsg,
  type BgSubmissionCompletedMsg,
} from '@/lib/messaging';
import {
  upsertSubmission,
  upsertSubmissions,
  getAllSubmissions,
  getSubmissionsByProblem,
  upsertProblem,
  upsertStudyPlan,
  getAllStudyPlans,
  getChatSession,
  getChatSessionByProblem,
  upsertChatSession,
} from '@/lib/db/repos';
import { nextNightlySync, takeUnknown } from '@/lib/sync';
import { submissionIdFromCheckUrl } from '@/lib/verdict';
import {
  getUserProfile,
  getSubmissionList,
  getProblemMetadata,
  getStudyPlanDetail,
} from '@/lib/graphql/queries';
import { resolveModel, migrateStoredModel } from '@/lib/ai/models';
import { buildTutorPrompt } from '@/lib/ai/systemPrompt';
import { buildCopilotPrompt, extractCodeBlock } from '@/lib/ai/copilotPrompt';
import {
  MAX_HINT_LEVEL,
  describeHintLevel,
  describeLearner,
  describeAttempts,
  describeLatest,
  type LatestVerdict,
} from '@/lib/ai/learnerContext';
import { describeApiError, describeStreamError, describeStopReason } from '@/lib/ai/errors';
import { computeStreaks } from '@/lib/stats/activity';
import { isStreakMilestone, type CompanionEvent } from '@/companion/mood';
import type { Submission, Difficulty, ProblemContext, ChatSession, ChatMessage } from '@/types';

// ── Storage helpers ───────────────────────────────────────────────────────────

async function getStoredPrefs() {
  const result = await chrome.storage.local.get([
    'username',
    'selectedModuleSlug',
    'lastBackfill',
    'backfillInProgress',
    'activePlanSlug',
  ]);
  return result as {
    username?: string;
    selectedModuleSlug?: string;
    lastBackfill?: number;
    backfillInProgress?: boolean;
    activePlanSlug?: string;
  };
}

async function storePrefs(patch: Record<string, unknown>): Promise<void> {
  await chrome.storage.local.set(patch);
}

// ── Problem context cache ─────────────────────────────────────────────────────
// Kept in memory; re-populated by content script on each problem page visit.
// Also persisted to chrome.storage.session so it survives service worker restarts.

let currentProblemContext: ProblemContext | null = null;
let currentTabId: number | null = null;

async function ensureContextHydrated(): Promise<void> {
  if (currentProblemContext !== null) return;
  const stored = await chrome.storage.session.get(['currentProblemContext', 'currentTabId']);
  currentProblemContext = (stored.currentProblemContext as ProblemContext | undefined) ?? null;
  currentTabId = (stored.currentTabId as number | undefined) ?? null;
}

// ── Side panel setup ─────────────────────────────────────────────────────────
// Guard against chrome.sidePanel being undefined if the permission hasn't been
// granted yet (e.g. first reload after adding the permission to the manifest).

if (chrome.sidePanel) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
}

// If the SW was killed mid-backfill, the flag stays true forever. Reset it on every startup
// so StatsTab's trigger can fire a fresh backfill when the panel next opens.
void chrome.storage.local.set({ backfillInProgress: false });

// A model picked in an older version may have been retired since.
void migrateStoredModel();

// ── webRequest observer ───────────────────────────────────────────────────────
// Registered at top-level so it survives service worker restarts.

chrome.webRequest.onCompleted.addListener(
  (details) => {
    const submissionId = submissionIdFromCheckUrl(details.url);
    if (!submissionId || details.tabId < 0) return;
    const msg: BgSubmissionCompletedMsg = { type: 'BG_SUBMISSION_COMPLETED', submissionId };
    chrome.tabs
      .sendMessage(details.tabId, msg)
      .catch(() => {
        // Content script may not be ready — safe to ignore
      });
  },
  // The submit flow polls .../<id>/v2/check/; the first pattern does not cover that path.
  { urls: ['https://leetcode.com/submissions/detail/*/check/', 'https://leetcode.com/submissions/detail/*/v2/check/'] },
);

// ── Backfill ──────────────────────────────────────────────────────────────────

async function broadcast(msg: BgBackfillProgressMsg): Promise<void> {
  chrome.runtime.sendMessage(msg).catch(() => {});
}

interface SyncOutcome {
  ok: boolean;
  added: number;
  error?: string;
}

let currentSync: Promise<SyncOutcome> | null = null;

// Only one sync at a time. A request made while one is running gets that run's
// outcome, since it is already bringing in whatever is new.
function runBackfill(catchUp = false): Promise<SyncOutcome> {
  if (currentSync) return currentSync;
  currentSync = syncSubmissions(catchUp).finally(() => {
    currentSync = null;
  });
  return currentSync;
}

// A full sync walks every page and shows progress. A catch-up walks only the
// newest pages, stops at the first one with nothing new, and stays quiet.
async function syncSubmissions(catchUp: boolean): Promise<SyncOutcome> {
  if (!catchUp) await storePrefs({ backfillInProgress: true });
  try {
    const knownIds = catchUp
      ? new Set((await getAllSubmissions()).map((s) => s.id))
      : new Set<string>();
    const { username } = await getUserProfile();
    await storePrefs({ username });

    // 1. Walk all submission pages
    // PAGE_SIZE=20 matches LeetCode's actual per-page cap for submissionList;
    // using a larger limit causes LC to return 20 items but we'd advance by
    // the larger number, silently skipping submissions.
    const PAGE_SIZE = 20;
    let offset = 0;
    let hasNext = true;
    const partialSubs: Omit<Submission, 'difficulty' | 'topicTags' | 'problemId'>[] = [];

    while (hasNext) {
      if (!catchUp) {
        await broadcast({
          type: 'BG_BACKFILL_PROGRESS',
          fetched: partialSubs.length,
          total: null,
          phase: 'submissions',
        });
      }
      const page = await getSubmissionList(offset, PAGE_SIZE);
      if (page.submissions.length === 0) break;
      if (catchUp) {
        const { fresh, reachedKnown } = takeUnknown(page.submissions, knownIds);
        partialSubs.push(...fresh);
        if (reachedKnown) break;
      } else {
        partialSubs.push(...page.submissions);
      }
      hasNext = page.hasNext;
      offset += page.submissions.length; // advance by actual count, not PAGE_SIZE
      await new Promise<void>((r) => setTimeout(r, 300));
    }

    // 2. Fetch metadata for each unique problem slug
    const uniqueSlugs = [...new Set(partialSubs.map((s) => s.problemSlug))];
    const cache = new Map<
      string,
      { difficulty: Difficulty; topicTags: string[]; id: number }
    >();
    let fetched = 0;

    if (!catchUp) {
      await broadcast({
        type: 'BG_BACKFILL_PROGRESS',
        fetched: 0,
        total: uniqueSlugs.length,
        phase: 'problems',
      });
    }

    for (const slug of uniqueSlugs) {
      try {
        const problem = await getProblemMetadata(slug);
        await upsertProblem(problem);
        cache.set(slug, {
          difficulty: problem.difficulty,
          topicTags: problem.topicTags,
          id: problem.id,
        });
      } catch {
        cache.set(slug, { difficulty: 'Medium', topicTags: [], id: 0 });
      }
      fetched++;
      if (fetched % 5 === 0) {
        if (!catchUp) {
          await broadcast({
            type: 'BG_BACKFILL_PROGRESS',
            fetched,
            total: uniqueSlugs.length,
            phase: 'problems',
          });
        }
        await new Promise<void>((r) => setTimeout(r, 100));
      }
    }

    // 3. Merge and persist full submissions
    const fullSubs: Submission[] = partialSubs.map((s) => {
      const meta = cache.get(s.problemSlug);
      return {
        ...s,
        difficulty: meta?.difficulty ?? 'Medium',
        topicTags: meta?.topicTags ?? [],
        problemId: meta?.id ?? 0,
      };
    });
    await upsertSubmissions(fullSubs);

    await storePrefs({ lastBackfill: Date.now(), backfillInProgress: false });
    // A catch-up that found nothing has nothing to redraw.
    if (!catchUp || fullSubs.length > 0) {
      await broadcast({
        type: 'BG_BACKFILL_PROGRESS',
        fetched: fullSubs.length,
        total: fullSubs.length,
        phase: 'done',
      });
    }
    return { ok: true, added: fullSubs.length };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    // A failed catch-up (signed out, offline) stays quiet; "Sync now" reports errors.
    if (catchUp) return { ok: false, added: 0, error };
    await storePrefs({ backfillInProgress: false });
    await broadcast({
      type: 'BG_BACKFILL_PROGRESS',
      fetched: 0,
      total: null,
      phase: 'error',
      error,
    });
    return { ok: false, added: 0, error };
  }
}

// ── Companion events ──────────────────────────────────────────────────────────
// One place that tells Blink (in the side panel and on the page) what happened.

function emitCompanion(event: CompanionEvent, toPage = true): void {
  const msg: BgCompanionEventMsg = { type: 'BG_COMPANION_EVENT', event };
  chrome.runtime.sendMessage(msg).catch(() => {});
  if (toPage && currentTabId !== null) {
    chrome.tabs.sendMessage(currentTabId, msg).catch(() => {});
  }
}

// ── Editor access ─────────────────────────────────────────────────────────────

async function getFreshCode(): Promise<string> {
  await ensureContextHydrated();
  if (currentTabId === null) return '';
  try {
    type MonacoWindow = { monaco?: { editor?: { getEditors?: () => { getValue(): string }[] } } };
    const results = await chrome.scripting.executeScript({
      target: { tabId: currentTabId },
      world: 'MAIN',
      func: () =>
        (window as unknown as MonacoWindow).monaco?.editor?.getEditors?.()[0]?.getValue() ?? '',
    });
    return (results?.[0]?.result as string) || '';
  } catch {
    return '';
  }
}

/**
 * Replaces the editor contents as one edit on Monaco's undo stack, so Cmd/Ctrl+Z
 * brings the student's own code back. (setValue would wipe the undo history.)
 */
async function writeCodeToEditor(code: string): Promise<void> {
  await ensureContextHydrated();
  if (currentTabId === null) throw new Error('No LeetCode problem tab is open.');
  type Range = unknown;
  type MonacoEditor = {
    getModel(): { getFullModelRange(): Range } | null;
    pushUndoStop(): void;
    executeEdits(source: string, edits: { range: Range; text: string; forceMoveMarkers: boolean }[]): boolean;
    revealLine(n: number): void;
    focus(): void;
  };
  type MonacoWindow = { monaco?: { editor?: { getEditors?: () => MonacoEditor[] } } };
  const results = await chrome.scripting.executeScript({
    target: { tabId: currentTabId },
    world: 'MAIN',
    func: (src: string) => {
      const editor = (window as unknown as MonacoWindow).monaco?.editor?.getEditors?.()[0];
      const model = editor?.getModel();
      if (!editor || !model) return false;
      editor.pushUndoStop();
      editor.executeEdits('leetcode-buddy', [
        { range: model.getFullModelRange(), text: src, forceMoveMarkers: true },
      ]);
      editor.pushUndoStop();
      editor.revealLine(1);
      return true;
    },
    args: [code],
  });
  if (results?.[0]?.result !== true) throw new Error('Could not find the code editor on the page.');
}

// ── AI Streaming ──────────────────────────────────────────────────────────────

interface AiRequest {
  /** Cacheable part of the system prompt (identical across a conversation's turns). */
  stable: string;
  /** Part that changes every turn; sent after the cache breakpoint. */
  live: string;
  maxTokens: number;
  /** Lower effort keeps tutoring replies quick; thinking is adaptive on current models. */
  effort?: 'low' | 'medium' | 'high';
}

/** Streams one reply. Resolves to true if a complete assistant message was stored. */
async function streamAIResponseWithPrompt(
  port: chrome.runtime.Port,
  session: ChatSession,
  request: AiRequest,
): Promise<boolean> {
  const stored = await chrome.storage.local.get(['anthropicApiKey', 'selectedModel']);
  const apiKey = stored.anthropicApiKey as string | undefined;
  const model = resolveModel(stored.selectedModel);

  if (!apiKey) {
    safePostMessage(port, {
      type: 'AI_ERROR',
      error: 'No API key yet. Open Settings (the gear at the top) and add your Anthropic key.',
    });
    return false;
  }

  const apiMessages = session.messages.map((m) => ({ role: m.role, content: m.content }));

  emitCompanion({ type: 'ai', active: true });
  try {
    let response: Response;
    try {
      response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model,
          // Thinking counts towards max_tokens on current models, so leave headroom.
          max_tokens: request.maxTokens,
          stream: true,
          ...(request.effort ? { output_config: { effort: request.effort } } : {}),
          system: [
            // The problem statement is resent on every turn; cache it (5-minute TTL).
            { type: 'text', text: request.stable, cache_control: { type: 'ephemeral' } },
            { type: 'text', text: request.live },
          ],
          messages: apiMessages,
        }),
      });
    } catch {
      safePostMessage(port, {
        type: 'AI_ERROR',
        error: "Couldn't reach Anthropic. Check your connection and try again.",
      });
      return false;
    }

    if (!response.ok || !response.body) {
      const errText = await response.text().catch(() => '');
      safePostMessage(port, { type: 'AI_ERROR', error: describeApiError(response.status, errText) });
      return false;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullContent = '';
    let stopReason: string | null = null;
    let streamError: string | null = null;

    try {
      while (streamError === null) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          let parsed: {
            type?: string;
            delta?: { type?: string; text?: string; stop_reason?: string | null };
            error?: { type?: string; message?: string };
          };
          try {
            parsed = JSON.parse(line.slice(6));
          } catch {
            continue; // not JSON: ignore
          }
          // Thinking blocks, pings and unknown event types are deliberately skipped.
          if (parsed.type === 'content_block_delta' && parsed.delta?.type === 'text_delta' && parsed.delta.text) {
            fullContent += parsed.delta.text;
            safePostMessage(port, { type: 'AI_CHUNK', chunk: parsed.delta.text });
          } else if (parsed.type === 'message_delta' && parsed.delta?.stop_reason) {
            stopReason = parsed.delta.stop_reason;
          } else if (parsed.type === 'error') {
            streamError = describeStreamError(parsed.error?.type, parsed.error?.message);
          }
        }
      }
    } catch {
      streamError = 'The connection dropped while Blink was replying. Try again.';
    }

    const stopNote = describeStopReason(stopReason);
    if (fullContent === '') {
      safePostMessage(port, {
        type: 'AI_ERROR',
        error: streamError ?? stopNote ?? 'The model returned an empty reply. Try again.',
      });
      return false;
    }

    // Keep whatever arrived, so the conversation stays consistent with what was shown.
    session.messages.push({ role: 'assistant', content: fullContent, timestamp: Date.now() });
    await upsertChatSession(session);
    safePostMessage(port, { type: 'AI_DONE' });
    if (streamError ?? stopNote) {
      safePostMessage(port, { type: 'AI_ERROR', error: (streamError ?? stopNote) as string });
    }
    return streamError === null && stopReason !== 'max_tokens' && stopReason !== 'refusal';
  } finally {
    emitCompanion({ type: 'ai', active: false });
  }
}

/** Refreshes a session's problem snapshot if the page has since given us a better one. */
async function refreshSessionContext(session: ChatSession): Promise<void> {
  await ensureContextHydrated();
  if (currentProblemContext && currentProblemContext.slug === session.problemSlug) {
    session.problemContext = currentProblemContext;
  }
}

async function latestVerdict(): Promise<LatestVerdict | null> {
  const s = await chrome.storage.session.get('latestVerdict');
  return (s.latestVerdict as LatestVerdict | undefined) ?? null;
}

async function streamAIResponse(port: chrome.runtime.Port, session: ChatSession): Promise<void> {
  await refreshSessionContext(session);
  const ctx = session.problemContext;
  const now = Date.now();
  // Read the editor on every message: the student keeps typing between turns.
  const [code, allSubs, latest] = await Promise.all([
    getFreshCode(),
    getAllSubmissions(),
    latestVerdict(),
  ]);
  const forProblem = allSubs.filter((s) => s.problemSlug === session.problemSlug);
  const prompt = buildTutorPrompt({
    problemTitle: ctx?.title ?? 'Unknown Problem',
    problemDifficulty: ctx?.difficulty ?? 'Medium',
    problemTags: ctx?.topicTags ?? [],
    problemStatement: ctx?.statement ?? '',
    userCurrentCode: code,
    hintLevel: describeHintLevel(session.hintLevel),
    learnerProfile: describeLearner(allSubs, ctx?.topicTags ?? []),
    attemptHistory: describeAttempts(forProblem, now),
    latestSubmission: describeLatest(latest, session.problemSlug, now),
  });
  await streamAIResponseWithPrompt(port, session, { ...prompt, maxTokens: 4096, effort: 'low' });
}

function safePostMessage(port: chrome.runtime.Port, msg: unknown): void {
  try {
    port.postMessage(msg);
  } catch {
    // Port may have been closed — ignore
  }
}

// ── AI Chat Port ──────────────────────────────────────────────────────────────
// Long-lived connection from the side panel's chat; handles streaming via SSE.

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'ai-chat') return;

  port.onMessage.addListener((msg: { type: string; [k: string]: unknown }) => {
    void (async () => {
      try {
        if (msg.type === 'INIT') {
          const sessionId = msg.sessionId as string;
          const session = await getChatSession(sessionId);
          if (!session) {
            safePostMessage(port, { type: 'AI_ERROR', error: 'That conversation no longer exists. Start a new chat.' });
            return;
          }
          safePostMessage(port, { type: 'SESSION', session });

          // Auto-stream if the last message is a pending user message
          const msgs = session.messages;
          if (msgs.length > 0 && msgs[msgs.length - 1].role === 'user') {
            await streamAIResponse(port, session);
          }
        }

        if (msg.type === 'SEND') {
          const sessionId = msg.sessionId as string;
          const session = await getChatSession(sessionId);
          if (!session) return;

          // `hintLevel` is set when the student pressed the hint button for this message.
          if (typeof msg.hintLevel === 'number') {
            session.hintLevel = Math.min(MAX_HINT_LEVEL, Math.max(0, msg.hintLevel));
          }
          session.messages.push({ role: 'user', content: msg.content as string, timestamp: Date.now() });
          await upsertChatSession(session);

          await streamAIResponse(port, session);
        }

        if (msg.type === 'NEW_CONVERSATION') {
          const currentSessionId = msg.currentSessionId as string;
          const old = await getChatSession(currentSessionId);
          await ensureContextHydrated();
          // Follow the page if the student has moved on to another problem.
          const context = currentProblemContext ?? old?.problemContext ?? null;
          const newSession: ChatSession = {
            id: crypto.randomUUID(),
            problemSlug: context?.slug ?? null,
            problemContext: context,
            startedAt: Date.now(),
            messages: [],
            hintLevel: 0,
          };
          await upsertChatSession(newSession);
          safePostMessage(port, { type: 'SESSION', session: newSession });
        }

        if (msg.type === 'SEND_COPILOT') {
          const sessionId = msg.sessionId as string;
          const session = await getChatSession(sessionId);
          if (!session) return;

          session.messages.push({ role: 'user', content: msg.content as string, timestamp: Date.now() });
          await upsertChatSession(session);
          await refreshSessionContext(session);

          const now = Date.now();
          const [freshCode, forProblem, latest] = await Promise.all([
            getFreshCode(),
            session.problemSlug ? getSubmissionsByProblem(session.problemSlug) : Promise.resolve([]),
            latestVerdict(),
          ]);
          const ctx = session.problemContext;
          const prompt = buildCopilotPrompt({
            problemTitle: ctx?.title ?? 'Unknown Problem',
            problemDifficulty: ctx?.difficulty ?? 'Medium',
            problemTags: ctx?.topicTags ?? [],
            problemStatement: ctx?.statement ?? '',
            userCurrentCode: freshCode,
            attemptHistory: describeAttempts(forProblem, now),
            latestSubmission: describeLatest(latest, session.problemSlug, now),
          });

          // A full file plus thinking needs room; see the migration guide's coding guidance.
          const complete = await streamAIResponseWithPrompt(port, session, { ...prompt, maxTokens: 16000 });

          // Only write a reply that finished: a truncated file would break their code.
          const lastMsg = session.messages[session.messages.length - 1];
          if (complete && lastMsg?.role === 'assistant') {
            const code = extractCodeBlock(lastMsg.content);
            if (code) {
              try {
                await writeCodeToEditor(code);
                safePostMessage(port, { type: 'CODE_WRITTEN' });
              } catch (err) {
                safePostMessage(port, {
                  type: 'CODE_WRITE_FAILED',
                  reason: err instanceof Error ? err.message : String(err),
                });
              }
            } else {
              safePostMessage(port, { type: 'CODE_WRITE_FAILED', reason: 'The reply had no code block to write.' });
            }
          }
        }
      } catch (err) {
        safePostMessage(port, {
          type: 'AI_ERROR',
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();
  });
});

// ── Message routing ───────────────────────────────────────────────────────────
// Chrome message handlers must return synchronously (void | boolean).
// Async work is wrapped in void IIFE so the handler returns synchronously.

addMessageListener('CONTENT_URL_CHANGED', (msg) => {
  void (async () => {
    // Clear problem context when navigating away from a problem page so the
    // side panel's ChatBar stops showing a stale problem title.
    if (!/\/problems\/[^/?#]+/.test(msg.url)) {
      currentProblemContext = null;
      currentTabId = null;
      void chrome.storage.session.set({ currentProblemContext: null, currentTabId: null });
      chrome.runtime.sendMessage({ type: 'BG_CONTEXT_UPDATED', context: null }).catch(() => {});
    }

    if (!msg.detectedPlanSlug) return;
    const prefs = await getStoredPrefs();
    if (!prefs.selectedModuleSlug) {
      await storePrefs({ activePlanSlug: msg.detectedPlanSlug });
      const plans = await getAllStudyPlans();
      if (!plans.find((p) => p.slug === msg.detectedPlanSlug)) {
        try {
          const plan = await getStudyPlanDetail(msg.detectedPlanSlug);
          await upsertStudyPlan(plan);
        } catch {
          // non-fatal
        }
      }
    }
  })();
});

addMessageListener('CONTENT_SUBMISSION_DETECTED', (msg, sender) => {
  void (async () => {
    let problem: Awaited<ReturnType<typeof getProblemMetadata>> | null = null;
    try {
      problem = await getProblemMetadata(msg.problemSlug);
      await upsertProblem(problem);
    } catch {
      // non-fatal
    }
    if (!msg.result) return;

    // Store the submission now instead of waiting for the next full sync, so
    // stats, streaks and the tutor see it straight away.
    const now = Date.now();
    await ensureContextHydrated();
    if (sender.tab?.id !== undefined) currentTabId = sender.tab.id;
    const before = await getAllSubmissions();
    const alreadyStored = before.some((s) => s.id === msg.submissionId);
    const submission: Submission = {
      id: msg.submissionId,
      problemSlug: msg.problemSlug,
      problemId: problem?.id ?? 0,
      title: problem?.title ?? currentProblemContext?.title ?? msg.problemSlug,
      difficulty: problem?.difficulty ?? currentProblemContext?.difficulty ?? 'Medium',
      topicTags: problem?.topicTags ?? [],
      status: msg.result.status,
      language: msg.result.language,
      timestamp: now,
      runtime: msg.result.runtime,
      memory: msg.result.memory,
    };
    if (!alreadyStored) await upsertSubmission(submission);

    const verdict: LatestVerdict = { slug: msg.problemSlug, result: msg.result, at: now };
    await chrome.storage.session.set({ latestVerdict: verdict });

    // The page already reacted to its own verdict; this one is for the side panel.
    emitCompanion(
      { type: 'verdict', status: msg.result.status, passed: msg.result.passed, total: msg.result.total },
      false,
    );

    // A streak milestone is reached by the first submission of the day.
    if (!alreadyStored) {
      const wasPractisedToday = computeStreaks(before, now).practisedToday;
      const after = computeStreaks([...before, submission], now);
      if (!wasPractisedToday && isStreakMilestone(after.current)) {
        emitCompanion({ type: 'streak', days: after.current });
      }
    }
  })();
});

addMessageListener('CONTENT_IDLE_CHANGED', (msg) => {
  // The page noticed the user went quiet or came back; let the panel's Blink follow.
  emitCompanion({ type: msg.idle ? 'idle' : 'activity' }, false);
});

addMessageListener('CONTENT_PROBLEM_CONTEXT', (msg, sender) => {
  currentProblemContext = msg.context;
  currentTabId = sender.tab?.id ?? null;
  void chrome.storage.session.set({
    currentProblemContext: msg.context,
    currentTabId: sender.tab?.id ?? null,
  });
  chrome.runtime.sendMessage({ type: 'BG_CONTEXT_UPDATED', context: msg.context }).catch(() => {});
});

addMessageListener('CONTENT_OPEN_POPUP', (_msg, sender) => {
  const tabId = sender.tab?.id;
  if (tabId !== undefined) {
    void chrome.sidePanel.open({ tabId }).catch(() => {
      // User gesture may not propagate through SW messages — toolbar icon is the fallback
    });
  }
});

addMessageListener('POPUP_TRIGGER_BACKFILL', (msg) => {
  void runBackfill(msg.catchUp === true);
});

addMessageListener('POPUP_CHECK_SUBMISSIONS', (_msg, _sender, sendResponse) => {
  void (async () => {
    const outcome = await runBackfill(true);
    sendResponse({ type: 'BG_SYNC_RESULT', ...outcome });
  })();
  return true; // keep channel open for async sendResponse
});

addMessageListener('POPUP_GET_STATUS', (_msg, _sender, sendResponse) => {
  void (async () => {
    const prefs = await getStoredPrefs();
    const allPlans = await getAllStudyPlans();
    sendResponse({
      type: 'BG_STATUS',
      prefs: {
        username: prefs.username ?? null,
        selectedModuleSlug: prefs.selectedModuleSlug ?? null,
        lastBackfill: prefs.lastBackfill ?? null,
        backfillInProgress: prefs.backfillInProgress ?? false,
      },
      activePlanSlug: prefs.selectedModuleSlug ?? prefs.activePlanSlug ?? null,
      availablePlans: allPlans,
    });
  })();
  return true; // keep channel open for async sendResponse
});

addMessageListener('POPUP_GET_CONTEXT', (_msg, _sender, sendResponse) => {
  void (async () => {
    await ensureContextHydrated();
    sendResponse({ type: 'BG_CONTEXT', context: currentProblemContext });
  })();
  return true;
});

addMessageListener('POPUP_SET_MODULE', (msg) => {
  void (async () => {
    await storePrefs({ selectedModuleSlug: msg.slug, activePlanSlug: msg.slug });
    if (msg.slug) {
      const plans = await getAllStudyPlans();
      const existing = plans.find((p) => p.slug === msg.slug);
      if (!existing || existing.problemSlugs.length === 0) {
        try {
          const plan = await getStudyPlanDetail(msg.slug);
          await upsertStudyPlan(plan);
        } catch {
          // non-fatal
        }
      }
    }
  })();
});

addMessageListener('POPUP_OPEN_CHAT', (msg, _sender, sendResponse) => {
  void (async () => {
    await ensureContextHydrated();
    const context = currentProblemContext;
    const problemSlug = context?.slug ?? null;

    let session = await getChatSessionByProblem(problemSlug);

    if (!session) {
      session = {
        id: crypto.randomUUID(),
        problemSlug,
        problemContext: context,
        startedAt: Date.now(),
        messages: [],
      };
    }

    const userMsg: ChatMessage = {
      role: 'user',
      content: msg.initialMessage,
      timestamp: Date.now(),
    };
    session.messages.push(userMsg);
    await upsertChatSession(session);

    sendResponse({ sessionId: session.id });
  })();
  return true; // keep message channel open for async sendResponse
});

// ── Nightly sync ──────────────────────────────────────────────────────────────
// A quiet catch-up just after local midnight. Chrome keeps the alarm across
// service-worker restarts, and fires a missed one when the browser next starts.
// Each run sets the next one, so it stays at midnight across clock changes.

const NIGHTLY_SYNC_ALARM = 'nightly-sync';

function scheduleNightlySync(): void {
  if (!chrome.alarms) return; // permission not granted yet (first reload after it was added)
  void chrome.alarms.create(NIGHTLY_SYNC_ALARM, { when: nextNightlySync(Date.now()) });
}

if (chrome.alarms) {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== NIGHTLY_SYNC_ALARM) return;
    scheduleNightlySync();
    void (async () => {
      const { lastBackfill } = await getStoredPrefs();
      // Before the first full sync there is nothing to catch up to.
      if (lastBackfill) await runBackfill(true);
    })();
  });
  void chrome.alarms.get(NIGHTLY_SYNC_ALARM).then((existing) => {
    if (!existing) scheduleNightlySync();
  });
}

// ── Install hook ──────────────────────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(({ reason }) => {
  // Re-apply panel behavior on every install/update in case the top-level call
  // ran before the sidePanel permission was fully granted.
  if (chrome.sidePanel) {
    void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
  }
  if (reason === 'install') void runBackfill();
});
