import { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { Header } from './components/Header';
import { LivePulseView } from './components/LivePulseView';
import { PastDaysArchiveView } from './components/PastDaysArchiveView';
import { SettingsBackupDrawer } from './components/SettingsBackupDrawer';
import { useChronoStorage } from './hooks/useChronoStorage';
import type { ActiveTab } from './types/chrono';
import { detectAiEngineStatus, type AiEngineStatus } from './utils/aiStatus';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('live');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const {
    nowMs,
    refreshNow,
    settings,
    rollingEntries,
    dailySummaries,
    cacheCount,
    totalStoredEntriesCount,
    setTheme,
    setPrimaryApiKey,
  } = useChronoStorage();

  const primaryApiKey = settings.geminiApiKeys[0] ?? '';

  const [aiStatus, setAiStatus] = useState<AiEngineStatus>({
    tier: 'demo-mode',
    badgeLabel: 'Checking AI...',
    detailText: 'Inspecting Chrome Built-in AI availability',
    isLocalReady: false,
  });

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  useEffect(() => {
    let cancelled = false;
    void detectAiEngineStatus(Boolean(primaryApiKey)).then((status) => {
      if (!cancelled) setAiStatus(status);
    });
    return () => {
      cancelled = true;
    };
  }, [primaryApiKey]);

  const handleToggleTheme = () => {
    void setTheme(settings.theme === 'dark' ? 'light' : 'dark');
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[var(--cp-bg)] text-[var(--cp-text)]">
        <Header
          activeTab={activeTab}
          onTabChange={setActiveTab}
          theme={settings.theme}
          onToggleTheme={handleToggleTheme}
          aiStatus={aiStatus}
          onOpenDrawer={() => setIsDrawerOpen(true)}
        />

        <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
          <AnimatePresence mode="wait">
            {activeTab === 'live' ? (
              <LivePulseView
                key="live"
                entries={rollingEntries}
                nowMs={nowMs}
                onActivityMutated={refreshNow}
              />
            ) : (
              <PastDaysArchiveView key="archive" summaries={dailySummaries} />
            )}
          </AnimatePresence>
        </main>

        <SettingsBackupDrawer
          isOpen={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          theme={settings.theme}
          onToggleTheme={handleToggleTheme}
          aiStatus={aiStatus}
          apiKeyInput={primaryApiKey}
          onSaveApiKey={setPrimaryApiKey}
          rollingCount={rollingEntries.length}
          totalEntriesCount={totalStoredEntriesCount}
          summariesCount={dailySummaries.length}
          cacheCount={cacheCount}
          autoPruneHours={settings.autoPruneHours}
        />
      </div>
    </MotionConfig>
  );
}

export default App;
