import { useState, useEffect } from 'react';
import { usePrefs } from '../hooks/usePrefs';
import type { ThemePreference, FontSize } from '@/types';
import { MODELS, DEFAULT_MODEL, resolveModel } from '@/lib/ai/models';
import { getAllProblems, getAllSubmissions } from '@/lib/db/repos';
import { buildExport, exportFileName } from '@/lib/exportData';


interface SettingsPanelProps {
  onClose: () => void;
}

export function SettingsPanel({ onClose }: SettingsPanelProps) {
  const { prefs, updatePref } = usePrefs();
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState(DEFAULT_MODEL);
  const [saved, setSaved] = useState(false);
  const [exported, setExported] = useState(false);

  useEffect(() => {
    chrome.storage.local
      .get(['anthropicApiKey', 'selectedModel'])
      .then((result) => {
        if (result.anthropicApiKey) setApiKey(result.anthropicApiKey as string);
        if (result.selectedModel) setModel(resolveModel(result.selectedModel));
      });
  }, []);

  const handleSave = async () => {
    await chrome.storage.local.set({ anthropicApiKey: apiKey, selectedModel: model });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  // Saves a file through the browser's own download; nothing is sent anywhere.
  const handleExport = async () => {
    const now = Date.now();
    const data = buildExport(await getAllSubmissions(), await getAllProblems(), now);
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = exportFileName(now);
    link.click();
    URL.revokeObjectURL(url);
    setExported(true);
    setTimeout(() => setExported(false), 2500);
  };

  return (
    <div className="p-4 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold">Settings</h2>
        <button
          onClick={onClose}
          className="btn px-2.5 py-1 text-xs"
        >
          Done
        </button>
      </div>

      {/* API Key */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="api-key" className="text-xs font-semibold text-theme-muted">
          Anthropic API key
        </label>
        <input
          id="api-key"
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder="sk-ant-api03-…"
          className="field px-3 py-2.5 text-sm"
        />
        <p className="text-2xs text-theme-muted leading-relaxed">
          Stored only in this browser and sent only to Anthropic. Create one at console.anthropic.com.
        </p>
      </div>

      {/* Model */}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="model" className="text-xs font-semibold text-theme-muted">
          Model
        </label>
        <select
          id="model"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          className="field px-3 py-2.5 text-sm"
        >
          {MODELS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </div>

      {/* Appearance */}
      <div className="flex flex-col gap-3 border-t border-theme-border pt-4">
        <p className="text-2xs font-semibold text-theme-muted">
          Appearance
        </p>

        {/* Theme */}
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-semibold text-theme-muted m-0">
            Theme
          </p>
          <div className="seg">
            {(['auto', 'light', 'dark'] as ThemePreference[]).map((t) => (
              <button
                key={t}
                aria-pressed={prefs.theme === t}
                onClick={() => void updatePref({ theme: t })}
                className="seg-item"
              >
                {t === 'auto' ? 'Auto' : t === 'light' ? 'Light' : 'Dark'}
              </button>
            ))}
          </div>
        </div>

        {/* High contrast */}
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-theme-text">High contrast</p>
            <p className="text-2xs text-theme-muted">Black and white with stronger outlines</p>
          </div>
          <button
            onClick={() => void updatePref({ highContrast: !prefs.highContrast })}
            className={`relative w-10 h-5 rounded-full transition-colors shrink-0 ${
              prefs.highContrast
                ? 'bg-theme-accent'
                : 'bg-theme-surface border border-theme-border'
            }`}
            role="switch"
            aria-label="High contrast"
            aria-checked={prefs.highContrast}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full shadow-sm ${prefs.highContrast ? 'bg-theme-on-accent' : 'bg-theme-text'} transition-transform ${
                prefs.highContrast ? 'translate-x-[18px]' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Font size */}
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-semibold text-theme-muted m-0">
            Font size
          </p>
          <div className="seg">
            {(['small', 'medium', 'large'] as FontSize[]).map((s) => (
              <button
                key={s}
                aria-pressed={prefs.fontSize === s}
                onClick={() => void updatePref({ fontSize: s })}
                className="seg-item"
              >
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* System prompt info */}
      <div className="bg-theme-surface border border-theme-border rounded-lg p-3">
        <p className="text-xs font-semibold text-theme-muted mb-1">Customise the tutor</p>
        <p className="text-2xs text-theme-muted leading-relaxed">
          Edit{' '}
          <code className="text-theme-accent-ink bg-[var(--color-border)] px-1 py-0.5 rounded text-2xs">
            src/lib/ai/systemPrompt.ts
          </code>{' '}
          in the extension source to change how Blink tutors. Rebuild after editing.
        </p>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-theme-text">Your data</p>
          <p className="text-2xs text-theme-muted">Submissions and problems as a JSON file. No key, no chats.</p>
        </div>
        <button className="btn shrink-0" onClick={() => void handleExport()}>
          {exported ? 'Downloaded' : 'Export data'}
        </button>
      </div>

      <button
        onClick={() => void handleSave()}
        className="btn btn-primary w-full py-2.5"
      >
        {saved ? 'Saved' : 'Save key and model'}
      </button>
    </div>
  );
}
