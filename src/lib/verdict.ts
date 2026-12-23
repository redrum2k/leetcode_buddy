import type { SubmissionResult, SubmissionStatus } from '@/types';

// LeetCode hands the finished result of its "check" poll to the page once; asking
// that URL again answers PENDING for good. So the verdict is read from the
// submissionDetails query instead, which keeps answering after judging is over.

export const SUBMISSION_DETAILS_QUERY = `query submissionDetails($id: Int!) {
  submissionDetails(submissionId: $id) {
    statusCode runtimeDisplay memoryDisplay totalCorrect totalTestcases
    lang { name }
    question { titleSlug }
  }
}`;

export interface SubmissionDetails {
  statusCode?: number | null;
  runtimeDisplay?: string | null;
  memoryDisplay?: string | null;
  totalCorrect?: number | null;
  totalTestcases?: number | null;
  lang?: { name?: string | null } | null;
  question?: { titleSlug?: string | null } | null;
}

/** LeetCode's status codes for a judged submission. Anything else is still being judged, or unknown. */
const FINAL: Record<number, SubmissionStatus> = {
  10: 'Accepted',
  11: 'Wrong Answer',
  12: 'Memory Limit Exceeded',
  13: 'Other', // Output Limit Exceeded
  14: 'Time Limit Exceeded',
  15: 'Runtime Error',
  20: 'Compile Error',
};

/** The verdict for the problem the page is on, or null while there is none to report yet. */
export function verdictFromDetails(details: SubmissionDetails | null | undefined, slug: string): SubmissionResult | null {
  if (!details || typeof details.statusCode !== 'number') return null;
  const status = FINAL[details.statusCode];
  if (!status) return null;
  if (details.question?.titleSlug !== slug) return null;
  return {
    status,
    language: details.lang?.name ?? 'unknown',
    runtime: details.runtimeDisplay || undefined,
    memory: details.memoryDisplay || undefined,
    passed: typeof details.totalCorrect === 'number' ? details.totalCorrect : undefined,
    total: typeof details.totalTestcases === 'number' ? details.totalTestcases : undefined,
  };
}

/**
 * The submission a "check" poll belongs to. LeetCode's submit flow polls
 * /submissions/detail/<id>/v2/check/; older pages use the same path without /v2/.
 * Run-code polls (ids like runcode_...) are not submissions and give null.
 */
export function submissionIdFromCheckUrl(url: string): string | null {
  return url.match(/\/submissions\/detail\/(\d+)\/(?:v\d+\/)?check\//)?.[1] ?? null;
}
