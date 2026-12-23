import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { installMockChrome, type MockOptions } from './mockChrome';
import { seed } from './seed';
import type { CompanionEvent, Mood } from '@/companion/mood';
import type { AppMessage } from '@/lib/messaging';

// Dev-only. Three views share this entry:
//   /                  the workbench: controls, the panel in a frame, the page in a frame, all moods
//   /?view=panel&...   just the side panel, as Chrome would show it
//   /?view=page&...    a stand-in LeetCode page with the real companion widget

const params = new URLSearchParams(location.search);
const view = params.get('view') ?? 'bench';
const root = createRoot(document.getElementById('root')!);

// &still=1 freezes all motion: handy for screenshots and for checking final states.
if (params.get('still') === '1') {
  const style = document.createElement('style');
  style.textContent = '*,*::before,*::after{animation:none!important;transition:none!important}';
  document.head.appendChild(style);
}

const MOODS: Mood[] = ['idle', 'notice', 'thinking', 'celebrate', 'encourage', 'busy', 'doze', 'streak'];
const EVENTS: [string, CompanionEvent][] = [
  ['New problem', { type: 'problem', slug: `p-${Date.now()}`, title: 'Coin Change' }],
  ['Accepted', { type: 'verdict', status: 'Accepted' }],
  ['Wrong Answer', { type: 'verdict', status: 'Wrong Answer', passed: 41, total: 57 }],
  ['Time limit', { type: 'verdict', status: 'Time Limit Exceeded', passed: 55, total: 57 }],
  ['Runtime error', { type: 'verdict', status: 'Runtime Error' }],
  ['AI starts', { type: 'ai', active: true }],
  ['AI stops', { type: 'ai', active: false }],
  ['Sync starts', { type: 'sync', active: true }],
  ['Sync stops', { type: 'sync', active: false }],
  ['7-day streak', { type: 'streak', days: 7 }],
  ['Goes idle', { type: 'idle' }],
  ['Comes back', { type: 'activity' }],
];

async function panel(): Promise<void> {
  const opts: MockOptions = {
    scenario: params.get('scenario') ?? 'data',
    theme: (params.get('theme') as MockOptions['theme']) ?? 'dark',
    highContrast: params.get('hc') === '1',
    fontSize: (params.get('font') as MockOptions['fontSize']) ?? 'medium',
  };
  const { emit } = installMockChrome(opts);
  await seed(opts.scenario);
  window.addEventListener('message', (e: MessageEvent<{ companion?: CompanionEvent }>) => {
    if (e.data?.companion) emit({ type: 'BG_COMPANION_EVENT', event: e.data.companion } as AppMessage);
  });
  await import('@/popup/index.css');
  const { App } = await import('@/popup/App');
  root.render(<App />);
}

async function page(): Promise<void> {
  installMockChrome({ scenario: 'data', theme: 'dark', highContrast: false, fontSize: 'medium' });
  const dark = params.get('lc') === 'dark';
  const { mountCompanion } = await import('@/content/widget');
  const c = dark
    ? { bg: '#1a1a1a', pane: '#262626', line: '#3e3e3e', text: '#eff1f6', dim: '#8a8a8a', code: '#1e1e1e' }
    : { bg: '#f0f0f0', pane: '#ffffff', line: '#e5e5e5', text: '#262626', dim: '#8c8c8c', code: '#ffffff' };
  document.body.style.cssText = `margin:0;background:${c.bg};font:14px system-ui;color:${c.text}`;
  root.render(
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, padding: 8, height: '100vh', boxSizing: 'border-box' }}>
      <div style={{ background: c.pane, borderRadius: 8, padding: 20, border: `1px solid ${c.line}` }}>
        <div style={{ color: c.dim, fontSize: 12 }}>Stand-in for a LeetCode problem page ({dark ? 'dark' : 'light'})</div>
        <h2 style={{ margin: '12px 0 6px' }}>3. Longest Substring Without Repeating Characters</h2>
        <span style={{ color: '#e0a100', fontSize: 12 }}>Medium</span>
        <p style={{ lineHeight: 1.6, color: c.text }}>Given a string s, find the length of the longest substring without repeating characters.</p>
        <p style={{ color: c.dim }}>Drag Blink, or focus it and use the arrow keys. Its place is remembered.</p>
      </div>
      <div style={{ background: c.code, borderRadius: 8, padding: 20, border: `1px solid ${c.line}`, fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 13, whiteSpace: 'pre', color: c.text }}>
        {'class Solution:\n    def lengthOfLongestSubstring(self, s: str) -> int:\n        pass'}
      </div>
    </div>,
  );
  const companion = mountCompanion({ onOpen: () => console.info('[preview] open side panel'), onIdleChange: () => {} });
  window.addEventListener('message', (e: MessageEvent<{ companion?: CompanionEvent }>) => {
    if (e.data?.companion) companion.dispatch(e.data.companion);
  });
}

function Bench() {
  const [scenario, setScenario] = useState('data');
  const [theme, setTheme] = useState('dark');
  const [hc, setHc] = useState(false);
  const [font, setFont] = useState('medium');
  const [lc, setLc] = useState('light');
  const [gallery, setGallery] = useState<{ blinkSvg: (m: Mood) => string } | null>(null);
  const panelRef = useRef<HTMLIFrameElement>(null);
  const pageRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    void Promise.all([import('@/companion/art')]).then(([art]) => {
      const style = document.createElement('style');
      style.textContent = art.BLINK_CSS;
      document.head.appendChild(style);
      setGallery({ blinkSvg: art.blinkSvg });
    });
  }, []);

  const fire = (event: CompanionEvent) => {
    const e = event.type === 'problem' ? { ...event, slug: `p-${Date.now()}` } : event;
    panelRef.current?.contentWindow?.postMessage({ companion: e }, '*');
    pageRef.current?.contentWindow?.postMessage({ companion: e }, '*');
  };

  const select = (label: string, value: string, set: (v: string) => void, options: string[]) => (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
      {label}
      <select value={value} onChange={(e) => set(e.target.value)} style={{ padding: 6 }}>
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    </label>
  );

  return (
    <div style={{ font: '14px system-ui', color: '#1c1e2e', background: '#eceef3', minHeight: '100vh', padding: 16, boxSizing: 'border-box' }}>
      <h1 style={{ fontSize: 18, margin: '0 0 12px' }}>LeetCode Buddy preview (dev only, mocked chrome.* and sample data)</h1>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end', marginBottom: 12 }}>
        {select('Panel scenario', scenario, setScenario, ['data', 'empty', 'first-run', 'loading', 'sync-error', 'no-problem', 'no-key', 'ai-error', 'write-fails'])}
        {select('Panel theme', theme, setTheme, ['dark', 'light', 'auto'])}
        {select('Font size', font, setFont, ['small', 'medium', 'large'])}
        {select('LeetCode page', lc, setLc, ['light', 'dark'])}
        <label style={{ fontSize: 12 }}><input type="checkbox" checked={hc} onChange={(e) => setHc(e.target.checked)} /> High contrast</label>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        <span style={{ fontSize: 12, alignSelf: 'center' }}>Send event:</span>
        {EVENTS.map(([label, event]) => (
          <button key={label} onClick={() => fire(event)} style={{ padding: '4px 8px' }}>{label}</button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
        <iframe
          ref={panelRef}
          title="Side panel"
          key={`${scenario}-${theme}-${hc}-${font}`}
          src={`?view=panel&scenario=${scenario}&theme=${theme}&hc=${hc ? 1 : 0}&font=${font}`}
          style={{ width: 400, height: 760, border: '1px solid #c8cbd6', borderRadius: 10, background: '#fff', flexShrink: 0 }}
        />
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <iframe
            ref={pageRef}
            title="LeetCode page"
            key={lc}
            src={`?view=page&lc=${lc}`}
            style={{ width: '100%', height: 360, border: '1px solid #c8cbd6', borderRadius: 10 }}
          />
          {gallery && ['#ffffff', '#1a1a1a', '#3c3c3c'].map((bg) => (
            <div key={bg} style={{ background: bg, borderRadius: 10, padding: 12, display: 'grid', gridTemplateColumns: 'repeat(8, 1fr)', gap: 8, border: '1px solid #c8cbd6' }}>
              {MOODS.map((m) => (
                <figure key={m} style={{ margin: 0, textAlign: 'center', color: bg === '#ffffff' ? '#555' : '#bbb', fontSize: 11 }}>
                  <div style={{ width: 72, height: 72, margin: '0 auto' }} dangerouslySetInnerHTML={{ __html: gallery.blinkSvg(m) }} />
                  <figcaption>{m}</figcaption>
                </figure>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

if (view === 'panel') void panel();
else if (view === 'page') void page();
else root.render(<React.StrictMode><Bench /></React.StrictMode>);
