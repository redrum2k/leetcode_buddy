import { describe, expect, it } from 'vitest';
import { buildProblemContext, titleFromDocumentTitle, type PageReading } from '@/lib/problemPage';
import type { ProblemContext } from '@/types';

const POST_TAB = "✅3 Method's || C++ || JAVA || PYTHON || Beginner Friendly🔥🔥🔥 - Two Sum - LeetCode";

function reading(over: Partial<PageReading> = {}): PageReading {
  return {
    slug: 'two-sum',
    headingTitle: null,
    documentTitle: 'Two Sum - LeetCode',
    difficulty: null,
    statement: '',
    topicTags: [],
    ...over,
  };
}

const described: ProblemContext = {
  slug: 'two-sum',
  title: '1. Two Sum',
  difficulty: 'Easy',
  statement: 'Given an array of integers nums…',
  topicTags: ['Array', 'Hash Table'],
};

describe('titleFromDocumentTitle', () => {
  it('reads the problem name', () => {
    expect(titleFromDocumentTitle('Two Sum - LeetCode')).toBe('Two Sum');
  });
  it('ignores a solution post title in front of the problem name', () => {
    expect(titleFromDocumentTitle(POST_TAB)).toBe('Two Sum');
  });
  it('returns null when the tab title is not a LeetCode problem title', () => {
    expect(titleFromDocumentTitle('LeetCode')).toBeNull();
  });
});

describe('buildProblemContext', () => {
  it('uses the Description heading when it is there', () => {
    const ctx = buildProblemContext(
      reading({ headingTitle: '1. Two Sum', difficulty: 'Easy', statement: 'S', topicTags: ['Array'] }),
      null,
    );
    expect(ctx).toMatchObject({ title: '1. Two Sum', difficulty: 'Easy', statement: 'S', topicTags: ['Array'] });
  });

  it('keeps title, difficulty, statement and tags when a solution post is opened', () => {
    const ctx = buildProblemContext(reading({ documentTitle: POST_TAB, currentCode: 'x' }), described);
    expect(ctx).toEqual({ ...described, currentCode: 'x' });
  });

  it('does not reuse another problem’s details', () => {
    const ctx = buildProblemContext(reading({ slug: 'add-two-numbers', documentTitle: 'Add Two Numbers - LeetCode' }), described);
    expect(ctx.title).toBe('Add Two Numbers');
    expect(ctx.statement).toBe('');
  });

  it('never takes a post title as the problem title, even with nothing remembered', () => {
    expect(buildProblemContext(reading({ documentTitle: POST_TAB }), null).title).toBe('Two Sum');
  });

  it('falls back to the slug', () => {
    expect(buildProblemContext(reading({ documentTitle: '' }), null).title).toBe('Two Sum');
  });
});
