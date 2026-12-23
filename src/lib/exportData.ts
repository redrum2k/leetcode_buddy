import type { Problem, Submission } from '@/types';

// A plain copy of what the extension has stored about your practice, for backups
// or for looking at it elsewhere. It deliberately leaves out the API key, chat
// history and settings.

export const EXPORT_FORMAT = 'leetcode-buddy-export';
export const EXPORT_VERSION = 1;

export interface DataExport {
  format: typeof EXPORT_FORMAT;
  version: number;
  exportedAt: string;
  submissions: Submission[];
  problems: Problem[];
}

export function buildExport(submissions: Submission[], problems: Problem[], now: number): DataExport {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: new Date(now).toISOString(),
    submissions: [...submissions].sort((a, b) => a.timestamp - b.timestamp),
    problems: [...problems].sort((a, b) => a.slug.localeCompare(b.slug)),
  };
}

export function exportFileName(now: number): string {
  return `leetcode-buddy-${new Date(now).toISOString().slice(0, 10)}.json`;
}

/** Checks that parsed JSON is one of our exports before anything reads it. */
export function isDataExport(value: unknown): value is DataExport {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Partial<DataExport>;
  return v.format === EXPORT_FORMAT && Array.isArray(v.submissions) && Array.isArray(v.problems);
}
