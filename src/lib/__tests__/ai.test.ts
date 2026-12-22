import { describe, it, expect } from 'vitest';
import { fillTemplate } from '../ai/template';
import { buildTutorPrompt, TUTOR_PROMPT, TUTOR_LIVE_CONTEXT } from '../ai/systemPrompt';
import { buildCopilotPrompt, extractCodeBlock } from '../ai/copilotPrompt';
import {
  describeHintLevel,
  hintRequestText,
  describeLearner,
  describeAttempts,
  describeLatest,
} from '../ai/learnerContext';
import { describeApiError, describeStopReason } from '../ai/errors';
import type { Submission } from '@/types';

const sub = (o: Partial<Submission>): Submission => ({
  id: Math.random().toString(),
  problemSlug: 'two-sum',
  problemId: 1,
  title: 'Two Sum',
  difficulty: 'Medium',
  topicTags: ['array'],
  status: 'Wrong Answer',
  language: 'python3',
  timestamp: 0,
  ...o,
});

describe('fillTemplate', () => {
  it('inserts values literally, including $ patterns found in code', () => {
    expect(fillTemplate('a {{x}} b', { x: "s.replace(/a/, '$&$1')" })).toBe("a s.replace(/a/, '$&$1') b");
  });
  it('leaves unknown placeholders alone', () => {
    expect(fillTemplate('{{nope}}', {})).toBe('{{nope}}');
  });
});

describe('tutor prompt', () => {
  const ctx = {
    problemTitle: 'Two Sum',
    problemDifficulty: 'Easy' as const,
    problemTags: ['Array', 'Hash Table'],
    problemStatement: 'Given an array…',
    userCurrentCode: 'def twoSum(): pass',
  };

  it('fills every placeholder', () => {
    const { stable, live } = buildTutorPrompt(ctx);
    expect(stable + live).not.toMatch(/\{\{\w+\}\}/);
    expect(stable).toContain('Two Sum');
    expect(live).toContain('def twoSum');
  });

  it('keeps everything that changes between turns out of the cached part', () => {
    for (const v of ['userCurrentCode', 'hintLevel', 'latestSubmission', 'attemptHistory', 'learnerProfile']) {
      expect(TUTOR_PROMPT).not.toContain(`{{${v}}}`);
      expect(TUTOR_LIVE_CONTEXT).toContain(`{{${v}}}`);
    }
    const a = buildTutorPrompt(ctx).stable;
    const b = buildTutorPrompt({ ...ctx, userCurrentCode: 'changed', hintLevel: 'Level 2' }).stable;
    expect(a).toBe(b);
  });
});

describe('copilot prompt', () => {
  it('extracts the first code block whatever the language tag', () => {
    expect(extractCodeBlock('hi\n```c++\nint x;\n```\nbye\n```py\nno\n```')).toBe('int x;');
    expect(extractCodeBlock('no code here')).toBeNull();
  });
  it('preserves indentation of the first line', () => {
    expect(extractCodeBlock('```python\n    indented\n```')).toBe('    indented');
  });
  it('puts the editor contents in the live part', () => {
    const p = buildCopilotPrompt({
      problemTitle: 'T', problemDifficulty: 'Easy', problemTags: [], problemStatement: 'S', userCurrentCode: 'CODE',
    });
    expect(p.live).toContain('CODE');
    expect(p.stable).not.toContain('CODE');
  });
});

describe('learner context', () => {
  it('describes each hint level and clamps out-of-range values', () => {
    expect(describeHintLevel(undefined)).toContain('Level 0');
    expect(describeHintLevel(2)).toContain('Level 2');
    expect(describeHintLevel(9)).toContain('Level 3');
    expect(hintRequestText(1)).not.toBe(hintRequestText(2));
  });

  it('flags when the problem touches a weak topic, matching names to slugs', () => {
    const subs = [sub({ topicTags: ['dynamic-programming'] }), sub({ topicTags: ['array'], status: 'Accepted' })];
    expect(describeLearner(subs, ['Dynamic Programming'])).toContain('This problem involves dynamic programming');
    expect(describeLearner(subs, ['Graph'])).toContain('None of them');
    expect(describeLearner([], [])).toContain('No submission history');
  });

  it('summarises earlier attempts', () => {
    const now = 10 * 86_400_000;
    const text = describeAttempts(
      [sub({ timestamp: now - 2 * 86_400_000 }), sub({ timestamp: now - 3 * 86_400_000, status: 'Time Limit Exceeded' })],
      now,
    );
    expect(text).toContain('2 submissions');
    expect(text).toContain('Most recent: Wrong Answer in python3, 2 days ago');
    expect(text).toContain('Not accepted yet');
    expect(describeAttempts([], now)).toContain('first go');
  });

  it('only reports a latest verdict that is recent and for this problem', () => {
    const latest = { slug: 'two-sum', at: 1_000_000, result: { status: 'Wrong Answer' as const, language: 'python3', passed: 41, total: 57 } };
    expect(describeLatest(latest, 'two-sum', 1_000_000 + 120_000)).toBe(
      'Wrong Answer 2 minutes ago (python3, 41 of 57 tests passed).',
    );
    expect(describeLatest(latest, 'other', 1_000_100)).toContain('None');
    expect(describeLatest(latest, 'two-sum', 1_000_000 + 3_600_000)).toContain('None');
  });
});

describe('api errors', () => {
  it('explains common failures in plain words', () => {
    expect(describeApiError(401, '{"error":{"type":"authentication_error","message":"invalid x-api-key"}}')).toContain('API key');
    expect(describeApiError(429, '')).toContain('Rate limit');
    expect(describeApiError(529, '')).toContain('overloaded');
    expect(describeApiError(400, '{"error":{"type":"invalid_request_error","message":"bad thing"}}')).toContain('bad thing');
    expect(describeApiError(400, 'not json')).toContain('400');
  });
  it('explains truncation and refusals, and stays quiet on a normal finish', () => {
    expect(describeStopReason('end_turn')).toBeNull();
    expect(describeStopReason('max_tokens')).toContain('cut off');
    expect(describeStopReason('refusal')).toContain('declined');
  });
});
