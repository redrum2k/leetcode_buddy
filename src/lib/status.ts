import type { SubmissionStatus } from '@/types';

const KNOWN: Record<string, SubmissionStatus> = {
  'Accepted': 'Accepted',
  'Wrong Answer': 'Wrong Answer',
  'Time Limit Exceeded': 'Time Limit Exceeded',
  'Runtime Error': 'Runtime Error',
  'Compile Error': 'Compile Error',
  'Memory Limit Exceeded': 'Memory Limit Exceeded',
};

/** Maps LeetCode's display string for a verdict onto the statuses we store. */
export function normaliseStatus(display: string): SubmissionStatus {
  return KNOWN[display] ?? 'Other';
}
