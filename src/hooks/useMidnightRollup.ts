import { useCallback, useEffect, useRef, useState } from 'react';
import { classifyEntriesBatchWithHybridAi } from '../ai/geminiEngine';
import { chronoDb } from '../db/chronoDb';
import { rollupCompletedDays } from '../db/chronoRepository';
import type { DailySummary } from '../types/chrono';
import { splitIntervalByCalendarDay, toDateKey } from '../utils/timeBoundary';

interface UseMidnightRollupParams {
  isReady: boolean;
  nowMs: number;
  lastRollupDateKey: string | null;
  apiKeys: string[];
  cloudModel: string;
}

export function useMidnightRollup({
  isReady,
  nowMs,
  lastRollupDateKey,
  apiKeys,
  cloudModel,
}: UseMidnightRollupParams) {
  const [recapSummary, setRecapSummary] = useState<DailySummary | null>(null);
  const [isRollingUp, setIsRollingUp] = useState(false);
  const isRunningRef = useRef(false);

  const runRollupCheck = useCallback(
    async (forceRecap = false): Promise<{ rolledUpCount: number }> => {
      if (!isReady || isRunningRef.current) return { rolledUpCount: 0 };

      const currentNowMs = Date.now();
      const todayDateKey = toDateKey(currentNowMs);

      if (!forceRecap && lastRollupDateKey === todayDateKey) {
        return { rolledUpCount: 0 };
      }

      isRunningRef.current = true;
      setIsRollingUp(true);

      try {
        // Gather any unrolled entries touching past calendar days that used heuristic/default rules
        const allEntries = await chronoDb.timelineEntries.toArray();
        const pendingAiBatch = allEntries.filter((entry) => {
          const touchesPast = splitIntervalByCalendarDay(
            entry.startTimestamp,
            entry.endTimestamp
          ).some((slice) => slice.dateKey < todayDateKey);

          const isDefaultOrRule =
            entry.aiReasoning.includes('Local rule') ||
            entry.aiReasoning.includes('Default local');

          return touchesPast && entry.rolledUpDate === null && isDefaultOrRule;
        });

        if (pendingAiBatch.length > 0 && apiKeys.length > 0) {
          const classified = await classifyEntriesBatchWithHybridAi(
            pendingAiBatch.map((e) => ({ id: e.id, title: e.title })),
            { apiKeys, cloudModel, db: chronoDb }
          );

          for (const entry of pendingAiBatch) {
            const result = classified.get(entry.id);
            if (result && result.engine !== 'rule') {
              await chronoDb.timelineEntries.update(entry.id, {
                category: result.category,
                aiReasoning: result.aiReasoning,
              });
            }
          }
        }

        const { rolledUpSummaries, yesterdaySummary } = await rollupCompletedDays(
          currentNowMs,
          chronoDb
        );
        if (yesterdaySummary && yesterdaySummary.totalLoggedMinutes > 0) {
          setRecapSummary(yesterdaySummary);
        }
        return { rolledUpCount: rolledUpSummaries.length };
      } finally {
        isRunningRef.current = false;
        setIsRollingUp(false);
      }
    },
    [apiKeys, cloudModel, isReady, lastRollupDateKey]
  );

  // Trigger on mount, minute tick across 00:00, and tab focus / visibilitychange
  useEffect(() => {
    if (!isReady) return;
    void runRollupCheck(false);
  }, [isReady, nowMs, lastRollupDateKey, runRollupCheck]);

  useEffect(() => {
    if (!isReady) return;

    const handleWake = () => {
      if (document.visibilityState === 'visible') {
        void runRollupCheck(false);
      }
    };

    window.addEventListener('focus', handleWake);
    document.addEventListener('visibilitychange', handleWake);
    return () => {
      window.removeEventListener('focus', handleWake);
      document.removeEventListener('visibilitychange', handleWake);
    };
  }, [isReady, runRollupCheck]);

  return {
    recapSummary,
    isRollingUp,
    dismissRecap: () => setRecapSummary(null),
    runRollupNow: () => runRollupCheck(true),
  };
}
