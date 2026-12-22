import { describe, it, expect } from 'vitest';
import { MODELS, DEFAULT_MODEL, resolveModel } from '../ai/models';

describe('models', () => {
  it('default is one of the offered models', () => {
    expect(MODELS.some((m) => m.id === DEFAULT_MODEL)).toBe(true);
  });
  it('keeps a model that is still offered', () => {
    expect(resolveModel('claude-haiku-5-5')).toBe('claude-haiku-5-5');
  });
  it('falls back to the default for retired or invalid ids', () => {
    expect(resolveModel('claude-sonnet-4-5')).toBe(DEFAULT_MODEL);
    expect(resolveModel(undefined)).toBe(DEFAULT_MODEL);
    expect(resolveModel(42)).toBe(DEFAULT_MODEL);
  });
});
