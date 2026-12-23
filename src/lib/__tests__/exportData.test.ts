import { describe, expect, it } from 'vitest';
import { buildExport, exportFileName, isDataExport } from '@/lib/exportData';
import type { Submission } from '@/types';

const sub = (id: string, timestamp: number): Submission => ({
  id, problemSlug: 'two-sum', problemId: 1, title: 'Two Sum', difficulty: 'Easy',
  topicTags: ['array'], status: 'Accepted', language: 'python3', timestamp,
});
const NOW = Date.UTC(2026, 11, 23, 12);

describe('data export', () => {
  it('holds submissions oldest first and nothing but practice data', () => {
    const out = buildExport([sub('b', 20), sub('a', 10)], [], NOW);
    expect(out.submissions.map((s) => s.id)).toEqual(['a', 'b']);
    expect(Object.keys(out).sort()).toEqual(['exportedAt', 'format', 'problems', 'submissions', 'version']);
    expect(out.exportedAt).toBe('2026-12-23T12:00:00.000Z');
  });
  it('names the file by date', () => {
    expect(exportFileName(NOW)).toBe('leetcode-buddy-2026-12-23.json');
  });
  it('recognises its own files and rejects others', () => {
    expect(isDataExport(JSON.parse(JSON.stringify(buildExport([sub('a', 1)], [], NOW))))).toBe(true);
    expect(isDataExport({ submissions: [] })).toBe(false);
    expect(isDataExport(null)).toBe(false);
  });
});
