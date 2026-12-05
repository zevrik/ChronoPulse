import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { AmbientPulseBackground } from './components/AmbientPulseBackground';
import { Header } from './components/Header';
import { LivePulseView } from './components/LivePulseView';
import { MorningRecapModal } from './components/MorningRecapModal';
import { OnboardingModal } from './components/OnboardingModal';
import { PastDaysArchiveView } from './components/PastDaysArchiveView';
import { SettingsBackupDrawer } from './components/SettingsBackupDrawer';
import { clearAllLocalData } from './db/chronoRepository';
import { seedDemoWorkspace } from './db/demoSeeder';
import { useChronoStorage } from './hooks/useChronoStorage';
import { useMidnightRollup } from './hooks/useMidnightRollup';
import { DEFAULT_COACHING_GOALS, type ActiveTab } from './types/chrono';
import { detectAiEngineStatus, type AiEngineStatus } from './utils/aiStatus';

const ONBOARDED_KEY = 'chronopulse.onboarded';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('live');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);

  const {
    isReady,
    nowMs,
    refreshNow,
    settings,
    rollingEntries,
    dailySummaries,
    hourlyMetrics,
    routineSignatures,
    cacheCount,
    totalStoredEntriesCount,
    setTheme,
    setApiKeys,
    setCloudModel,
    setCoachingGoals,
  } = useChronoStorage();

  const coachingGoals = settings.coachingGoals ?? DEFAULT_COACHING_GOALS;

  const { recapSummary, dismissRecap, runRollupNow } = useMidnightRollup({
    isReady,
    nowMs,
    lastRollupDateKey: settings.lastRollupDateKey,
    apiKeys: settings.geminiApiKeys,
    cloudModel: settings.cloudModel,
  });

  const [aiStatus, setAiStatus] = useState<AiEngineStatus>({
    tier: 'demo-mode',
    badgeLabel: 'Checking AI...',
    detailText: 'Inspecting Chrome Built-in AI availability',
    isLocalReady: false,
  });

  const hasCheckedOnboardingRef = useRef(false);

  // Show onboarding once on initial load if workspace is completely empty
  useEffect(() => {
    if (!isReady || hasCheckedOnboardingRef.current) return;
    hasCheckedOnboardingRef.current = true;
    const alreadyOnboarded = window.localStorage.getItem(ONBOARDED_KEY) === '1';
    if (
      !alreadyOnboarded &&
      totalStoredEntriesCount === 0 &&
      dailySummaries.length === 0 &&
      settings.geminiApiKeys.length === 0
    ) {
      setIsOnboardingOpen(true);
    }
  }, [
    isReady,
    totalStoredEntriesCount,
    dailySummaries.length,
    settings.geminiApiKeys.length,
  ]);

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
    void detectAiEngineStatus(settings.geminiApiKeys.length > 0).then((status) => {
      if (!cancelled) setAiStatus(status);
    });
    return () => {
      cancelled = true;
    };
  }, [settings.geminiApiKeys]);

  useEffect(() => {
    const handleShortcuts = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsDrawerOpen(false);
        setIsOnboardingOpen(false);
        dismissRecap();
        return;
      }

      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return;

      if (event.key === '1') setActiveTab('live');
      if (event.key === '2') setActiveTab('archive');
    };

    window.addEventListener('keydown', handleShortcuts);
    return () => window.removeEventListener('keydown', handleShortcuts);
  }, [dismissRecap]);

  const handleToggleTheme = () => {
    void setTheme(settings.theme === 'dark' ? 'light' : 'dark');
  };

  const handleCloseOnboarding = () => {
    window.localStorage.setItem(ONBOARDED_KEY, '1');
    setIsOnboardingOpen(false);
  };

  const handleLoadDemoData = async () => {
    await seedDemoWorkspace(Date.now());
    refreshNow();
  };

  const handleDeleteAllData = async () => {
    await clearAllLocalData();
    dismissRecap();
    refreshNow();
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen bg-[var(--cp-bg)] text-[var(--cp-text)]">
        <AmbientPulseBackground />

        <div className="relative z-10">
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
                summaries={dailySummaries}
                goals={coachingGoals}
                signatures={routineSignatures}
                nowMs={nowMs}
                apiKeys={settings.geminiApiKeys}
                cloudModel={settings.cloudModel}
                onActivityMutated={refreshNow}
              />
            ) : (
              <PastDaysArchiveView
                key="archive"
                summaries={dailySummaries}
                liveEntries={rollingEntries}
                hourlyMetrics={hourlyMetrics}
                signatures={routineSignatures}
                goals={coachingGoals}
                nowMs={nowMs}
                apiKeys={settings.geminiApiKeys}
                trendModel={settings.trendModel}
                onSaveGoals={setCoachingGoals}
              />
            )}
          </AnimatePresence>
        </main>

        <SettingsBackupDrawer
          isOpen={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          theme={settings.theme}
          onToggleTheme={handleToggleTheme}
          aiStatus={aiStatus}
          apiKeys={settings.geminiApiKeys}
          cloudModel={settings.cloudModel}
          onSaveApiKeys={setApiKeys}
          onSaveCloudModel={setCloudModel}
          onOpenOnboarding={() => setIsOnboardingOpen(true)}
          onRunRollupNow={runRollupNow}
          onLoadDemoData={handleLoadDemoData}
          onDeleteAllData={handleDeleteAllData}
          rollingCount={rollingEntries.length}
          totalEntriesCount={totalStoredEntriesCount}
          summariesCount={dailySummaries.length}
          cacheCount={cacheCount}
          autoPruneHours={settings.autoPruneHours}
        />

        <MorningRecapModal
          summary={recapSummary}
          onClose={dismissRecap}
          onViewArchive={() => setActiveTab('archive')}
        />

        <OnboardingModal
          isOpen={isOnboardingOpen}
          aiStatus={aiStatus}
          initialKeys={settings.geminiApiKeys}
          onClose={handleCloseOnboarding}
          onSaveApiKeys={setApiKeys}
          onLoadDemoData={handleLoadDemoData}
        />
        </div>
      </div>
    </MotionConfig>
  );
}

export default App;
