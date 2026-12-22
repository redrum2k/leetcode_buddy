import { useState, useEffect, useRef } from 'react';
import { StatsTab } from './components/StatsTab';
import { ProblemAreasTab } from './components/ProblemAreasTab';
import { SolvedTab } from './components/SolvedTab';
import { ChatBar } from './components/ChatBar';
import { ChatView } from './components/ChatView';
import { SettingsPanel } from './components/SettingsPanel';
import { usePrefs } from './hooks/usePrefs';
import { useTheme } from './hooks/useTheme';
import { useCompanion } from './hooks/useCompanion';
import { Blink, useDataVersion } from './ui';
import { getAllSubmissions } from '@/lib/db/repos';
import { computeStreaks, type Streaks } from '@/lib/stats/activity';

const TABS = ['stats', 'areas', 'solved'] as const;
type Tab = (typeof TABS)[number];

const TAB_LABELS: Record<Tab, string> = {
  stats: 'Stats',
  areas: 'Weak spots',
  solved: 'Solved',
};

const STORAGE_KEY_TAB = 'lb_lastTab';
const STORAGE_KEY_CHAT = 'lb_lastChatSessionId';

/** What Blink says in the header when nothing in particular is happening. */
function restingLine(streaks: Streaks | null, hasData: boolean): string {
  if (!streaks) return '';
  if (!hasData) return "Hi, I'm Blink. Sync your submissions and I'll light things up.";
  if (streaks.practisedToday) {
    return streaks.current > 1
      ? `${streaks.current}-day streak, and today's already lit.`
      : "Today's lantern is lit. Nice start.";
  }
  if (streaks.current > 0) return `${streaks.current}-day streak. One submission today keeps it lit.`;
  return 'No streak running. One submission lights the lantern.';
}

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  );
}

export function App() {
  const { prefs } = usePrefs();
  useTheme(prefs);
  const { mood, line, celebrateKey } = useCompanion(prefs.backfillInProgress);
  const version = useDataVersion();

  const [activeTab, setActiveTab] = useState<Tab>('stats');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chatSessionId, setChatSessionId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [streaks, setStreaks] = useState<Streaks | null>(null);
  const [hasData, setHasData] = useState(false);
  const direction = useRef(1);
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ stats: null, areas: null, solved: null });

  // Restore last view on mount
  useEffect(() => {
    chrome.storage.local.get([STORAGE_KEY_TAB, STORAGE_KEY_CHAT]).then((result) => {
      const tab = result[STORAGE_KEY_TAB] as Tab | undefined;
      if (tab && TABS.includes(tab)) setActiveTab(tab);
      if (result[STORAGE_KEY_CHAT]) setChatSessionId(result[STORAGE_KEY_CHAT] as string);
      setLoaded(true);
    });
  }, []);

  useEffect(() => {
    getAllSubmissions()
      .then((subs) => {
        setHasData(subs.length > 0);
        setStreaks(computeStreaks(subs, Date.now()));
      })
      .catch(() => setStreaks({ current: 0, longest: 0, practisedToday: false }));
  }, [version]);

  const handleTabChange = (tab: Tab) => {
    direction.current = TABS.indexOf(tab) >= TABS.indexOf(activeTab) ? 1 : -1;
    setActiveTab(tab);
    void chrome.storage.local.set({ [STORAGE_KEY_TAB]: tab, [STORAGE_KEY_CHAT]: null });
  };

  const handleTabKey = (e: React.KeyboardEvent) => {
    const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const next = TABS[(TABS.indexOf(activeTab) + delta + TABS.length) % TABS.length];
    handleTabChange(next);
    tabRefs.current[next]?.focus();
  };

  const handleOpenChat = (sid: string) => {
    setChatSessionId(sid);
    void chrome.storage.local.set({ [STORAGE_KEY_CHAT]: sid });
  };

  const handleCloseChat = () => {
    setChatSessionId(null);
    void chrome.storage.local.set({ [STORAGE_KEY_CHAT]: null });
  };

  if (!loaded) return <div className="w-full h-screen bg-theme-base" />;

  const said = line || restingLine(streaks, hasData);
  const activeIndex = TABS.indexOf(activeTab);

  return (
    <div className="w-full h-screen flex flex-col bg-theme-base text-theme-text font-sans overflow-hidden">
      {/* Header: Blink and whatever it has to say */}
      <header
        key={celebrateKey}
        className={`flex items-center gap-3 pl-3 pr-2 py-2 border-b border-theme-border shrink-0 ${celebrateKey ? 'accept-sweep' : ''}`}
      >
        <Blink mood={mood} size={52} title={`Blink, ${mood}`} />
        <div className="flex-1 min-w-0">
          <h1 className="text-2xs font-bold text-theme-muted">LeetCode Buddy</h1>
          <p key={said} className="text-sm font-bold leading-snug m-0 rise" aria-live="polite">
            {said || '\u00a0'}
          </p>
        </div>
        {!chatSessionId && (
          <button
            onClick={() => setSettingsOpen((v) => !v)}
            aria-label="Settings"
            aria-pressed={settingsOpen}
            title="Settings"
            className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
              settingsOpen
                ? 'text-theme-accent-ink bg-theme-accent-tint'
                : 'text-theme-muted hover:text-theme-text hover:bg-theme-elevated'
            }`}
          >
            <GearIcon />
          </button>
        )}
      </header>

      {chatSessionId ? (
        <ChatView sessionId={chatSessionId} onClose={handleCloseChat} mood={mood} />
      ) : settingsOpen ? (
        <div className="flex-1 overflow-y-auto sheet-enter">
          <SettingsPanel onClose={() => setSettingsOpen(false)} />
        </div>
      ) : (
        <>
          <div className="px-3 pt-2.5 pb-2 shrink-0">
            <div
              role="tablist"
              aria-label="Views"
              onKeyDown={handleTabKey}
              className="relative grid grid-cols-3 p-1 rounded-xl bg-theme-surface border border-theme-border"
            >
              <span
                aria-hidden="true"
                className="absolute top-1 bottom-1 left-1 rounded-lg bg-theme-elevated border border-theme-border transition-transform duration-200 ease-out"
                style={{ width: 'calc((100% - 0.5rem) / 3)', transform: `translateX(${activeIndex * 100}%)` }}
              />
              {TABS.map((tab) => (
                <button
                  key={tab}
                  ref={(el) => { tabRefs.current[tab] = el; }}
                  role="tab"
                  id={`tab-${tab}`}
                  aria-selected={activeTab === tab}
                  aria-controls="tabpanel"
                  tabIndex={activeTab === tab ? 0 : -1}
                  onClick={() => handleTabChange(tab)}
                  className={`relative py-1.5 text-sm rounded-lg transition-colors ${
                    activeTab === tab ? 'font-extrabold text-theme-text' : 'font-semibold text-theme-muted hover:text-theme-text'
                  }`}
                >
                  {TAB_LABELS[tab]}
                </button>
              ))}
            </div>
          </div>

          <div
            key={activeTab}
            id="tabpanel"
            role="tabpanel"
            aria-labelledby={`tab-${activeTab}`}
            className="flex-1 overflow-y-auto view-enter"
            style={{ ['--dir' as string]: direction.current }}
          >
            {activeTab === 'stats' && <StatsTab />}
            {activeTab === 'areas' && <ProblemAreasTab />}
            {activeTab === 'solved' && <SolvedTab />}
          </div>

          <ChatBar onOpenChat={handleOpenChat} />
        </>
      )}
    </div>
  );
}
