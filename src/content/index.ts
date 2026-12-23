import { mountCompanion } from './widget';
import { sendMessage } from '@/lib/messaging';
import type { AppMessage } from '@/lib/messaging';
import { normaliseStatus } from '@/lib/status';
import { buildProblemContext } from '@/lib/problemPage';
import type { Difficulty, ProblemContext, SubmissionResult } from '@/types';

const companion = mountCompanion({
  onOpen: () => {
    sendMessage({ type: 'CONTENT_OPEN_POPUP' }).catch(console.error);
  },
  onIdleChange: (idle) => {
    sendMessage({ type: 'CONTENT_IDLE_CHANGED', idle }).catch(() => {});
  },
});

// Sync state lives in storage, so Blink is right even if the sync began before this page loaded.
chrome.storage.local.get('backfillInProgress').then((s) => {
  if (s.backfillInProgress) companion.dispatch({ type: 'sync', active: true });
});
chrome.storage.local.onChanged.addListener((changes) => {
  if (changes.backfillInProgress) {
    companion.dispatch({ type: 'sync', active: Boolean(changes.backfillInProgress.newValue) });
  }
});

// ── URL detection (SPA-aware) ─────────────────────────────────────────────────

function extractPlanSlug(url: string): string | null {
  const match = url.match(/\/(?:study-plan|studyplan)\/([^/?#]+)/);
  return match?.[1] ?? null;
}

function extractProblemSlug(url: string): string | null {
  const match = url.match(/\/problems\/([^/?#]+)\//);
  return match?.[1] ?? null;
}

function reportUrl(url: string): void {
  sendMessage({
    type: 'CONTENT_URL_CHANGED',
    url,
    detectedPlanSlug: extractPlanSlug(url),
  }).catch(console.error);
}

// ── Problem context extraction ────────────────────────────────────────────────

function extractDifficulty(): Difficulty | null {
  const el =
    (document.querySelector('[class*="difficulty-"]') as HTMLElement | null) ??
    (document.querySelector(
      '.text-difficulty-easy, .text-difficulty-medium, .text-difficulty-hard',
    ) as HTMLElement | null);
  const text = el?.textContent?.trim() ?? '';
  if (text === 'Easy' || text === 'Medium' || text === 'Hard') return text;
  return null;
}

// Only the Description tab's heading, which links to the problem itself.
// Solution posts and other tabs have no such heading.
function extractHeadingTitle(slug: string): string | null {
  const link = document.querySelector(
    `.text-title-large a[href^="/problems/${CSS.escape(slug)}/"]`,
  ) as HTMLElement | null;
  return link?.textContent?.trim() || null;
}

function extractStatement(): string {
  const el =
    (document.querySelector('[data-track-load="description_content"]') as HTMLElement | null) ??
    (document.querySelector('.elfjS') as HTMLElement | null);
  return el?.textContent?.trim() ?? '';
}

function extractTopicTags(): string[] {
  const tags: string[] = [];
  document.querySelectorAll('a[href*="/tag/"]').forEach((el) => {
    const t = el.textContent?.trim();
    if (t) tags.push(t);
  });
  return [...new Set(tags)];
}

// Only a rough preview of the visible lines. The tutor and Copilot read the
// real editor contents through the background (chrome.scripting, MAIN world).
function extractCurrentCode(): string | undefined {
  const editorEl = document.querySelector('.view-lines') as HTMLElement | null;
  return editorEl?.textContent?.trim() || undefined;
}

// The last context read once the page had settled. Tabs that do not show the
// description (Solutions, Editorial, Submissions) reuse its details.
let lastContext: ProblemContext | null = null;
let announcedSlug: string | null = null;

function sendProblemContext(slug: string, settled: boolean): void {
  const context = buildProblemContext(
    {
      slug,
      headingTitle: extractHeadingTitle(slug),
      documentTitle: document.title,
      difficulty: extractDifficulty(),
      statement: extractStatement(),
      topicTags: extractTopicTags(),
      currentCode: extractCurrentCode(),
    },
    lastContext,
  );
  sendMessage({ type: 'CONTENT_PROBLEM_CONTEXT', context }).catch(console.error);
  if (!settled) return;
  lastContext = context;
  // Switching tabs inside the same problem is not a new problem.
  if (announcedSlug !== slug) {
    announcedSlug = slug;
    companion.dispatch({ type: 'problem', slug, title: context.title });
  }
}

function maybeSendContext(url: string): void {
  const slug = extractProblemSlug(url);
  if (!slug) return;
  // Immediate attempt (the page may not be rendered yet), then once it has loaded.
  // Blink announces the problem on the second pass, when the title is reliable.
  sendProblemContext(slug, false);
  setTimeout(() => {
    if (extractProblemSlug(location.href) === slug) sendProblemContext(slug, true);
  }, 1500);
}

let lastUrl = '';
function onUrlMaybeChanged(): void {
  if (location.href === lastUrl) return;
  lastUrl = location.href;
  reportUrl(lastUrl);
  maybeSendContext(lastUrl);
}

onUrlMaybeChanged();

// LeetCode is a single-page app. Content scripts run in an isolated world, so a
// pushState patch here does not see the page's own calls; the Navigation API
// event does. popstate covers back/forward on browsers without it.
const nav = (window as unknown as { navigation?: EventTarget }).navigation;
nav?.addEventListener('navigatesuccess', onUrlMaybeChanged);
nav?.addEventListener('currententrychange', onUrlMaybeChanged);
window.addEventListener('popstate', onUrlMaybeChanged);

// ── Submission verdicts ───────────────────────────────────────────────────────
// The background only sees that a poll of the check endpoint completed, not its
// body. LeetCode keeps the finished result at the same URL, so we read it here
// (same origin, the user's own session) once it reports SUCCESS.

interface CheckResponse {
  state?: string;
  status_msg?: string;
  lang?: string;
  status_runtime?: string;
  status_memory?: string;
  total_correct?: number | null;
  total_testcases?: number | null;
}

const reported = new Set<string>();
const inFlight = new Set<string>();

async function readVerdict(submissionId: string): Promise<void> {
  if (reported.has(submissionId) || inFlight.has(submissionId)) return;
  const slug = extractProblemSlug(location.href);
  if (!slug) return;
  inFlight.add(submissionId);
  try {
    const res = await fetch(`/submissions/detail/${submissionId}/check/`, { credentials: 'same-origin' });
    if (!res.ok) return;
    const data = (await res.json()) as CheckResponse;
    if (data.state !== 'SUCCESS' || !data.status_msg) return; // still judging; the next poll retries
    reported.add(submissionId);
    const result: SubmissionResult = {
      status: normaliseStatus(data.status_msg),
      language: data.lang ?? 'unknown',
      runtime: data.status_runtime || undefined,
      memory: data.status_memory || undefined,
      passed: typeof data.total_correct === 'number' ? data.total_correct : undefined,
      total: typeof data.total_testcases === 'number' ? data.total_testcases : undefined,
    };
    companion.dispatch({ type: 'verdict', status: result.status, passed: result.passed, total: result.total });
    sendMessage({
      type: 'CONTENT_SUBMISSION_DETECTED',
      submissionId,
      problemSlug: slug,
      result,
    }).catch(console.error);
  } catch {
    // Reading the verdict is best-effort; the next full sync still picks the submission up.
  } finally {
    inFlight.delete(submissionId);
  }
}

chrome.runtime.onMessage.addListener((msg: AppMessage) => {
  if (msg.type === 'BG_SUBMISSION_COMPLETED') void readVerdict(msg.submissionId);
  // The verdict and the problem are handled locally above; the rest comes from the background.
  if (msg.type === 'BG_COMPANION_EVENT' && msg.event.type !== 'verdict' && msg.event.type !== 'problem') {
    companion.dispatch(msg.event);
  }
});
