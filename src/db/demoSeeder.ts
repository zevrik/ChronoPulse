import { subDays } from 'date-fns';
import { chronoDb } from './chronoDb';
import { updateSettings, upsertTimelineEntry } from './chronoRepository';
import type { DailySummary, HourlyMetricRecord, RoutineSignatureRecord } from '../types/chrono';
import { buildDailySummaryFromCategoryMinutes, toDateKey } from '../utils/timeBoundary';

export async function seedDemoWorkspace(nowMs: number = Date.now()): Promise<void> {
  const today = new Date(nowMs);

  // Seed 14 days of DailySummaries so Weekly (This Week vs Last Week) & Monthly views are rich
  const summaryRows: DailySummary[] = [];
  const hourlyRows: HourlyMetricRecord[] = [];

  for (let offset = 14; offset >= 1; offset -= 1) {
    const dayDate = subDays(today, offset);
    const dateKey = toDateKey(dayDate.getTime());
    const weekday = dayDate.getDay();
    const isThisWeek = offset <= 7;

    // This week shows improved productivity & lower waste compared to last week
    const prod = isThisWeek ? 270 + (offset % 3) * 45 : 210 + (offset % 3) * 30;
    const nec = 470 + (offset % 2) * 20;
    const fun = isThisWeek ? 140 + (offset % 2) * 25 : 170 + (offset % 2) * 30;
    const waste = isThisWeek ? 25 + (offset % 3) * 10 : 65 + (offset % 3) * 15;

    const base = buildDailySummaryFromCategoryMinutes(
      dateKey,
      { PRODUCTIVITY: prod, NECESSARY: nec, FUN: fun, WASTE: waste },
      nowMs
    );

    const workMins = Math.round(prod * 0.65);
    const studyMins = Math.round(prod * 0.2);
    const projectMins = prod - workMins - studyMins;

    summaryRows.push({
      ...base,
      longestProductiveSessionMinutes: isThisWeek ? 105 + (offset % 3) * 15 : 75 + (offset % 2) * 15,
      idleMinutes: Math.max(0, 1440 - base.totalLoggedMinutes),
      contextMinutes: {
        work: workMins,
        study: studyMins,
        project: projectMins,
        health: nec,
        personal: fun,
      },
    });

    // Populate hourly heatmap metrics for this historical day
    const dayBlocks: Array<{
      hour: number;
      prod: number;
      nec: number;
      fun: number;
      waste: number;
      ctx?: HourlyMetricRecord['contextMinutes'];
    }> = [
      { hour: 0, prod: 0, nec: 60, fun: 0, waste: 0, ctx: { health: 60 } },
      { hour: 1, prod: 0, nec: 60, fun: 0, waste: 0, ctx: { health: 60 } },
      { hour: 2, prod: 0, nec: 60, fun: 0, waste: 0, ctx: { health: 60 } },
      { hour: 3, prod: 0, nec: 60, fun: 0, waste: 0, ctx: { health: 60 } },
      { hour: 4, prod: 0, nec: 60, fun: 0, waste: 0, ctx: { health: 60 } },
      { hour: 5, prod: 0, nec: 60, fun: 0, waste: 0, ctx: { health: 60 } },
      { hour: 6, prod: 0, nec: 60, fun: 0, waste: 0, ctx: { health: 60 } },
      { hour: 7, prod: 0, nec: 45, fun: 0, waste: 0, ctx: { health: 45 } },
      { hour: 9, prod: 60, nec: 0, fun: 0, waste: 0, ctx: { work: 60 } },
      { hour: 10, prod: 60, nec: 0, fun: 0, waste: 0, ctx: { work: 60 } },
      { hour: 11, prod: isThisWeek ? 55 : 40, nec: 0, fun: 0, waste: 0, ctx: { work: isThisWeek ? 55 : 40 } },
      { hour: 14, prod: 50, nec: 0, fun: 0, waste: 0, ctx: { study: 50 } },
      { hour: 15, prod: isThisWeek ? 50 : 30, nec: 0, fun: 0, waste: isThisWeek ? 10 : 25, ctx: { project: isThisWeek ? 50 : 30 } },
      { hour: 20, prod: 0, nec: 0, fun: 60, waste: 0, ctx: { personal: 60 } },
      { hour: 21, prod: 0, nec: 0, fun: 50, waste: isThisWeek ? 15 : 30, ctx: { personal: 50 } },
    ];

    for (const b of dayBlocks) {
      hourlyRows.push({
        id: `${dateKey}-${b.hour}`,
        dateKey,
        weekday,
        hour: b.hour,
        productivityMinutes: b.prod,
        necessaryMinutes: b.nec,
        funMinutes: b.fun,
        wasteMinutes: b.waste,
        contextMinutes: b.ctx,
      });
    }
  }

  await chronoDb.dailySummaries.bulkPut(summaryRows);
  await chronoDb.hourlyMetrics.bulkPut(hourlyRows);

  // Seed recurring routine signatures
  const yesterdayKey = toDateKey(subDays(today, 1).getTime());
  const signatures: RoutineSignatureRecord[] = [
    {
      signatureKey: 'coding & architecture sprint::9',
      normalizedPhrase: 'coding & architecture sprint',
      displayLabel: 'Coding & architecture sprint',
      category: 'PRODUCTIVITY',
      contextLabel: 'work',
      hourBucket: 9,
      avgStartMinutesOfDay: 9 * 60 + 5,
      avgDurationMinutes: 110,
      occurrences: 9,
      lastSeenDateKey: yesterdayKey,
    },
    {
      signatureKey: 'study system design::14',
      normalizedPhrase: 'study system design',
      displayLabel: 'Study system design',
      category: 'PRODUCTIVITY',
      contextLabel: 'study',
      hourBucket: 14,
      avgStartMinutesOfDay: 14 * 60 + 15,
      avgDurationMinutes: 60,
      occurrences: 6,
      lastSeenDateKey: yesterdayKey,
    },
    {
      signatureKey: 'sleeping (overnight rest)::23',
      normalizedPhrase: 'sleeping (overnight rest)',
      displayLabel: 'Sleeping (overnight rest)',
      category: 'NECESSARY',
      contextLabel: 'health',
      hourBucket: 23,
      avgStartMinutesOfDay: 23 * 60 + 30,
      avgDurationMinutes: 420,
      occurrences: 12,
      lastSeenDateKey: yesterdayKey,
    },
    {
      signatureKey: 'toothbrush & fresh up::7',
      normalizedPhrase: 'toothbrush & fresh up',
      displayLabel: 'Toothbrush & fresh up',
      category: 'NECESSARY',
      contextLabel: 'health',
      hourBucket: 7,
      avgStartMinutesOfDay: 7 * 60,
      avgDurationMinutes: 30,
      occurrences: 12,
      lastSeenDateKey: yesterdayKey,
    },
  ];
  await chronoDb.routineSignatures.bulkPut(signatures);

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
  const sleepEnd = sleepStart + 420 * 60_000;

  const morningRoutineStart = sleepEnd;
  const morningRoutineEnd = morningRoutineStart + 35 * 60_000;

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
      contextLabel: 'personal' as const,
      aiReasoning: 'Intentional evening leisure (Demo Mode)',
    },
    {
      id: 'demo-sleep',
      startTimestamp: sleepStart,
      endTimestamp: Math.min(sleepEnd, nowMs - 125 * 60_000),
      title: 'Sleeping (overnight rest)',
      category: 'NECESSARY' as const,
      contextLabel: 'health' as const,
      aiReasoning: 'Essential daily sleep (Demo Mode)',
    },
    {
      id: 'demo-fresh',
      startTimestamp: morningRoutineStart,
      endTimestamp: Math.min(morningRoutineEnd, nowMs - 95 * 60_000),
      title: 'Toothbrush, shower & fresh up',
      category: 'NECESSARY' as const,
      contextLabel: 'health' as const,
      aiReasoning: 'Essential daily hygiene (Demo Mode)',
    },
    {
      id: 'demo-reels',
      startTimestamp: midStart,
      endTimestamp: midEnd,
      title: 'Scrolled short-form reels',
      category: 'WASTE' as const,
      contextLabel: 'personal' as const,
      aiReasoning: 'Passive feed scrolling (Demo Mode)',
    },
    {
      id: 'demo-deep-work',
      startTimestamp: recentStart,
      endTimestamp: recentEnd,
      title: 'Built ChronoPulse analytics dashboard',
      category: 'PRODUCTIVITY' as const,
      contextLabel: 'project' as const,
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
