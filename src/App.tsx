import { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { Header } from './components/Header';
import { LivePulseView } from './components/LivePulseView';
import { PastDaysArchiveView } from './components/PastDaysArchiveView';
import { SettingsBackupDrawer } from './components/SettingsBackupDrawer';
import type { ActiveTab, ThemeMode } from './types/chrono';
import { detectAiEngineStatus, type AiEngineStatus } from './utils/aiStatus';

const THEME_STORAGE_KEY = 'chronopulse.theme';
const BYOK_STORAGE_KEY = 'chronopulse.geminiKey';

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (stored === 'light' || stored === 'dark') return stored;
  return 'dark';
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('live');
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [apiKey, setApiKey] = useState<string>(() =>
    typeof window !== 'undefined' ? window.localStorage.getItem(BYOK_STORAGE_KEY) ?? '' : ''
  );
  const [aiStatus, setAiStatus] = useState<AiEngineStatus>({
    tier: 'demo-mode',
    badgeLabel: 'Checking AI...',
    detailText: 'Inspecting Chrome Built-in AI availability',
    isLocalReady: false,
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  useEffect(() => {
    let cancelled = false;
    void detectAiEngineStatus(Boolean(apiKey)).then((status) => {
      if (!cancelled) setAiStatus(status);
    });
    return () => {
      cancelled = true;
    };
  }, [apiKey]);

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const handleSaveApiKey = (nextKey: string) => {
    setApiKey(nextKey);
    if (nextKey) {
      window.localStorage.setItem(BYOK_STORAGE_KEY, nextKey);
    } else {
      window.localStorage.removeItem(BYOK_STORAGE_KEY);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[var(--cp-bg)] text-[var(--cp-text)]">
        <Header
          activeTab={activeTab}
          onTabChange={setActiveTab}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          aiStatus={aiStatus}
          onOpenDrawer={() => setIsDrawerOpen(true)}
        />

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
          <AnimatePresence mode="wait">
            {activeTab === 'live' ? (
              <LivePulseView key="live" />
            ) : (
              <PastDaysArchiveView key="archive" />
            )}
          </AnimatePresence>
        </main>

        <SettingsBackupDrawer
          isOpen={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          aiStatus={aiStatus}
          apiKeyInput={apiKey}
          onSaveApiKey={handleSaveApiKey}
        />
      </div>
    </MotionConfig>
  );
}

export default App;
