// Single source of truth for the Claude models the extension offers.
// IDs checked against https://platform.claude.com/docs/en/models/overview (2026-12).

export interface ModelOption {
  id: string;
  label: string;
}

export const MODELS: readonly ModelOption[] = [
  { id: 'claude-sonnet-5-6', label: 'Claude Sonnet 5.6 (recommended)' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (fastest, cheapest)' },
  { id: 'claude-opus-5-6', label: 'Claude Opus 5.6 (more capable, slower)' },
  { id: 'claude-fable-5-2', label: 'Claude Fable 5.2 (most capable)' },
];

export const DEFAULT_MODEL = 'claude-sonnet-5-6';

/** Maps a stored model id to one we still offer; retired or unknown ids fall back to the default. */
export function resolveModel(stored: unknown): string {
  return typeof stored === 'string' && MODELS.some((m) => m.id === stored) ? stored : DEFAULT_MODEL;
}

/** Rewrites a stored `selectedModel` that no longer exists. Safe to call on every startup. */
export async function migrateStoredModel(): Promise<void> {
  const { selectedModel } = await chrome.storage.local.get('selectedModel');
  if (selectedModel !== undefined && resolveModel(selectedModel) !== selectedModel) {
    await chrome.storage.local.set({ selectedModel: DEFAULT_MODEL });
  }
}
