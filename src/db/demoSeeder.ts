import { subDays } from 'date-fns';
import { chronoDb } from './chronoDb';
import { updateSettings, upsertTimelineEntry } from './chronoRepository';
import { buildDailySummaryFromCategoryMinutes, toDateKey } from '../utils/timeBoundary';

export async function seedDemoWorkspace(nowMs: number = Date.now()): Promise<void> {
  const today = new Date(nowMs);
  const d1 = toDateKey(subDays(today, 1).getTime());
  const d2 = toDateKey(subDays(today, 2).getTime());
  const d3 = toDateKey(subDays(today, 3).getTime());

  // Seed historical Past Days Archive (strictly numeric totals & percentages — zero task text)
  await chronoDb.dailySummaries.bulkPut([
    buildDailySummaryFromCategoryMinutes(
      d3,
      { PRODUCTIVITY: 360, NECESSARY: 510, FUN: 160, WASTE: 80 },
      nowMs
    ),
    buildDailySummaryFromCategoryMinutes(
      d2,
      { PRODUCTIVITY: 400, NECESSARY: 495, FUN: 150, WASTE: 65 },
      nowMs
    ),
    buildDailySummaryFromCategoryMinutes(
      d1,
      { PRODUCTIVITY: 420, NECESSARY: 500, FUN: 180, WASTE: 90 },
      nowMs
    ),
  ]);

  // Seed rolling 24h entries spanning across 12:00 AM midnight
  const yesterdayEveningStart = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - 1,
    21,
    0,
    0,
    0
  ).getTime();
  const yesterdayEveningEnd = yesterdayEveningStart + 90 * 60_000;

  const sleepStart = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - 1,
    23,
    30,
    0,
    0
  ).getTime();
  const sleepEnd = sleepStart + 420 * 60_000; // 23:30 -> 06:30

  const morningRoutineStart = sleepEnd;
  const morningRoutineEnd = morningRoutineStart + 35 * 60_000; // 06:30 -> 07:05

  const recentEnd = nowMs - 15 * 60_000;
  const recentStart = recentEnd - 75 * 60_000;

  const midEnd = recentStart - 30 * 60_000;
  const midStart = midEnd - 25 * 60_000;

  const minAllowedStart = nowMs - 23 * 3_600_000;

  const demoItems = [
    {
      id: 'demo-movie',
      startTimestamp: Math.max(yesterdayEveningStart, minAllowedStart),
      endTimestamp: Math.max(yesterdayEveningEnd, minAllowedStart + 60 * 60_000),
      title: 'Watched sci-fi movie with friends',
      category: 'FUN' as const,
      aiReasoning: 'Intentional evening leisure (Demo Mode)',
    },
    {
      id: 'demo-sleep',
      startTimestamp: sleepStart,
      endTimestamp: Math.min(sleepEnd, nowMs - 125 * 60_000),
      title: 'Sleeping (overnight rest)',
      category: 'NECESSARY' as const,
      aiReasoning: 'Essential daily sleep (Demo Mode)',
    },
    {
      id: 'demo-fresh',
      startTimestamp: morningRoutineStart,
      endTimestamp: Math.min(morningRoutineEnd, nowMs - 95 * 60_000),
      title: 'Toothbrush, shower & fresh up',
      category: 'NECESSARY' as const,
      aiReasoning: 'Essential daily hygiene (Demo Mode)',
    },
    {
      id: 'demo-reels',
      startTimestamp: midStart,
      endTimestamp: midEnd,
      title: 'Scrolled short-form reels',
      category: 'WASTE' as const,
      aiReasoning: 'Passive feed scrolling (Demo Mode)',
    },
    {
      id: 'demo-deep-work',
      startTimestamp: recentStart,
      endTimestamp: recentEnd,
      title: 'Built hybrid Gemini AI classifier',
      category: 'PRODUCTIVITY' as const,
      aiReasoning: 'Focused feature implementation (Demo Mode)',
    },
  ].filter(
    (item) =>
      item.endTimestamp > nowMs - 24 * 3_600_000 && item.endTimestamp > item.startTimestamp
  );

  for (const item of demoItems) {
    await upsertTimelineEntry(item, nowMs, chronoDb);
  }

  await updateSettings({ lastRollupDateKey: toDateKey(nowMs) }, chronoDb);
}
