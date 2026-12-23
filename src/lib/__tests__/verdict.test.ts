import { describe, expect, it } from 'vitest';
import { verdictFromDetails } from '@/lib/verdict';

const accepted = {
  statusCode: 10, runtimeDisplay: '2 ms', memoryDisplay: '14.9 MB', totalCorrect: 66, totalTestcases: 66,
  lang: { name: 'cpp' }, question: { titleSlug: 'two-sum' },
};

describe('verdictFromDetails', () => {
  it('reads a judged submission', () => {
    expect(verdictFromDetails(accepted, 'two-sum')).toEqual({
      status: 'Accepted', language: 'cpp', runtime: '2 ms', memory: '14.9 MB', passed: 66, total: 66,
    });
    expect(verdictFromDetails({ ...accepted, statusCode: 11, totalCorrect: 41 }, 'two-sum')?.status).toBe('Wrong Answer');
    expect(verdictFromDetails({ ...accepted, statusCode: 20 }, 'two-sum')?.status).toBe('Compile Error');
  });
  it('reports nothing while the submission is still being judged or is missing', () => {
    expect(verdictFromDetails(null, 'two-sum')).toBeNull();
    expect(verdictFromDetails({ ...accepted, statusCode: null }, 'two-sum')).toBeNull();
    expect(verdictFromDetails({ ...accepted, statusCode: 0 }, 'two-sum')).toBeNull();
  });
  it('ignores a submission that belongs to another problem', () => {
    expect(verdictFromDetails(accepted, 'three-sum')).toBeNull();
  });
  it('leaves out figures LeetCode did not give', () => {
    const r = verdictFromDetails({ statusCode: 14, question: { titleSlug: 'two-sum' } }, 'two-sum');
    expect(r).toEqual({ status: 'Time Limit Exceeded', language: 'unknown', runtime: undefined, memory: undefined, passed: undefined, total: undefined });
  });
});
