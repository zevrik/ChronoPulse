import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { chronoDb } from '../db/chronoDb';
import {
  DEFAULT_SETTINGS,
  getAllDailySummaries,
  getOrInitSettings,
  getRolling24hEntries,
  pruneAgedTimelineEntries,
  updateSettings,
} from '../db/chronoRepository';
import type {
  AppSettingsRecord,
  CoachingGoal,
  DailySummary,
  HourlyMetricRecord,
  RoutineSignatureRecord,
  ThemeMode,
  TimelineEntry,
} from '../types/chrono';

const LEGACY_THEME_KEY = 'chronopulse.theme';
const LEGACY_BYOK_KEY = 'chronopulse.geminiKey';

export function useChronoStorage() {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      const current = await getOrInitSettings(chronoDb);
      const patch: Partial<Omit<AppSettingsRecord, 'id'>> = {};

      if (typeof window !== 'undefined') {
        const legacyTheme = window.localStorage.getItem(LEGACY_THEME_KEY);
        if (
          (legacyTheme === 'light' || legacyTheme === 'dark') &&
          current.updatedAt === 0 &&
          legacyTheme !== current.theme
        ) {
          patch.theme = legacyTheme;
        }
        const legacyKey = window.localStorage.getItem(LEGACY_BYOK_KEY);
        if (legacyKey && current.geminiApiKeys.length === 0) {
          patch.geminiApiKeys = [legacyKey];
          window.localStorage.removeItem(LEGACY_BYOK_KEY);
        }
      }

      if (Object.keys(patch).length > 0) {
        await updateSettings(patch, chronoDb);
      }

      await pruneAgedTimelineEntries(Date.now(), current.autoPruneHours, chronoDb);

      if (!cancelled) {
        setIsReady(true);
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  const settings = useLiveQuery(() => chronoDb.settings.get('singleton'), []);
  const rollingEntries = useLiveQuery(
    () => getRolling24hEntries(nowMs, chronoDb),
    [nowMs],
    [] as TimelineEntry[]
  );
  const dailySummaries = useLiveQuery(
    () => getAllDailySummaries(chronoDb),
    [],
    [] as DailySummary[]
  );
  const hourlyMetrics = useLiveQuery(
    () => chronoDb.hourlyMetrics.toArray(),
    [],
    [] as HourlyMetricRecord[]
  );
  const routineSignatures = useLiveQuery(
    () => chronoDb.routineSignatures.toArray(),
    [],
    [] as RoutineSignatureRecord[]
  );
  const cacheCount = useLiveQuery(() => chronoDb.activityCache.count(), [], 0);
  const totalStoredEntriesCount = useLiveQuery(() => chronoDb.timelineEntries.count(), [], 0);

  const resolvedSettings = settings ?? DEFAULT_SETTINGS;

  const setTheme = async (theme: ThemeMode) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LEGACY_THEME_KEY, theme);
    }
    await updateSettings({ theme }, chronoDb);
  };

  const setPrimaryApiKey = async (key: string) => {
    const trimmed = key.trim();
    const rest = resolvedSettings.geminiApiKeys.slice(1);
    const nextKeys = trimmed ? [trimmed, ...rest] : rest;
    await updateSettings({ geminiApiKeys: nextKeys }, chronoDb);
  };

  const setApiKeys = async (keys: string[]) => {
    const cleaned = Array.from(new Set(keys.map((k) => k.trim()).filter(Boolean)));
    await updateSettings({ geminiApiKeys: cleaned }, chronoDb);
  };

  const setCloudModel = async (cloudModel: string) => {
    const trimmed = cloudModel.trim() || 'gemini-3.1-flash-lite';
    await updateSettings({ cloudModel: trimmed }, chronoDb);
  };

  const setCoachingGoals = async (coachingGoals: CoachingGoal[]) => {
    await updateSettings({ coachingGoals }, chronoDb);
  };

  const refreshNow = () => {
    setNowMs(Date.now());
  };

  return {
    isReady,
    nowMs,
    refreshNow,
    settings: resolvedSettings,
    rollingEntries,
    dailySummaries,
    hourlyMetrics,
    routineSignatures,
    cacheCount,
    totalStoredEntriesCount,
    setTheme,
    setPrimaryApiKey,
    setApiKeys,
    setCloudModel,
    setCoachingGoals,
  };
}
