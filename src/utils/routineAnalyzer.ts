import { format } from 'date-fns';
import type { ActivityCategory, DailySummary, TimelineEntry } from '../types/chrono';
import { computeLive24hTotals } from './timeBoundary';
import { buildContinuousTimelineItems } from './timelineEngine';

export interface RoutineReduceTarget {
  target: string;
  cutMinutes: number;
  action: string;
}

export interface RoutineCoachingAdvice {
  summary: string;
  reclaimableMinutes: number;
  currentProductivityPct: number;
  projectedProductivityPct: number;
  reduceTargets: RoutineReduceTarget[];
  protectNote: string;
  sourceLabel: string;
}

export interface RoutineSnapshot {
  entryCount: number;
  totalLoggedMinutes: number;
  unloggedMinutes: number;
  productivityMinutes: number;
  necessaryMinutes: number;
  funMinutes: number;
  wasteMinutes: number;
  currentProductivityPct: number;
  topWasteBlocks: Array<{ title: string; minutes: number; timeRange: string }>;
  topFunBlocks: Array<{ title: string; minutes: number; timeRange: string }>;
  largestDaytimeGap: { minutes: number; timeRange: string } | null;
  peakProductivityPeriod: string | null;
  weeklyAvg: {
    days: number;
    productivityPct: number;
    necessaryPct: number;
    funPct: number;
    wastePct: number;
  } | null;
}

type DayPeriod = 'Morning (05-12)' | 'Afternoon (12-17)' | 'Evening (17-22)' | 'Night (22-05)';

function getDayPeriod(timestamp: number): DayPeriod {
  const hour = new Date(timestamp).getHours();
  if (hour >= 5 && hour < 12) return 'Morning (05-12)';
  if (hour >= 12 && hour < 17) return 'Afternoon (12-17)';
  if (hour >= 17 && hour < 22) return 'Evening (17-22)';
  return 'Night (22-05)';
}

function formatRange(startTs: number, endTs: number): string {
  return `${format(new Date(startTs), 'HH:mm')}–${format(new Date(endTs), 'HH:mm')}`;
}

export function buildRoutineSnapshot(
  entries: TimelineEntry[],
  summaries: DailySummary[],
  nowMs: number = Date.now()
): RoutineSnapshot {
  const breakdown = computeLive24hTotals(entries, nowMs);

  const wasteBlocks = entries
    .filter((e) => e.category === 'WASTE')
    .sort((a, b) => b.durationMinutes - a.durationMinutes)
    .slice(0, 3)
    .map((e) => ({
      title: e.title,
      minutes: e.durationMinutes,
      timeRange: formatRange(e.startTimestamp, e.endTimestamp),
    }));

  const funBlocks = entries
    .filter((e) => e.category === 'FUN')
    .sort((a, b) => b.durationMinutes - a.durationMinutes)
    .slice(0, 2)
    .map((e) => ({
      title: e.title,
      minutes: e.durationMinutes,
      timeRange: formatRange(e.startTimestamp, e.endTimestamp),
    }));

  // Find largest unlogged gap (>= 30m) outside deep overnight hours (00:00–06:00)
  const railItems = buildContinuousTimelineItems(entries, nowMs, 30);
  const candidateGaps = railItems
    .filter((item): item is Extract<typeof item, { type: 'gap' }> => item.type === 'gap')
    .filter((gap) => {
      const midHour = new Date((gap.startTimestamp + gap.endTimestamp) / 2).getHours();
      return midHour >= 7 && midHour <= 22;
    })
    .sort((a, b) => b.durationMinutes - a.durationMinutes);

  const largestDaytimeGap = candidateGaps[0]
    ? {
        minutes: candidateGaps[0].durationMinutes,
        timeRange: formatRange(candidateGaps[0].startTimestamp, candidateGaps[0].endTimestamp),
      }
    : null;

  // Determine peak productivity window
  const periodProdTotals: Record<DayPeriod, number> = {
    'Morning (05-12)': 0,
    'Afternoon (12-17)': 0,
    'Evening (17-22)': 0,
    'Night (22-05)': 0,
  };
  for (const e of entries) {
    if (e.category === 'PRODUCTIVITY') {
      periodProdTotals[getDayPeriod(e.startTimestamp)] += e.durationMinutes;
    }
  }
  const bestPeriod = (Object.entries(periodProdTotals) as Array<[DayPeriod, number]>).sort(
    (a, b) => b[1] - a[1]
  )[0];
  const peakProductivityPeriod = bestPeriod && bestPeriod[1] > 0 ? bestPeriod[0] : null;

  const recentSummaries = summaries.slice(0, 7);
  const weeklyAvg =
    recentSummaries.length > 0
      ? {
          days: recentSummaries.length,
          productivityPct: Math.round(
            recentSummaries.reduce((s, d) => s + d.productivityPct, 0) / recentSummaries.length
          ),
          necessaryPct: Math.round(
            recentSummaries.reduce((s, d) => s + (d.necessaryPct ?? 0), 0) /
              recentSummaries.length
          ),
          funPct: Math.round(
            recentSummaries.reduce((s, d) => s + d.funPct, 0) / recentSummaries.length
          ),
          wastePct: Math.round(
            recentSummaries.reduce((s, d) => s + d.wastePct, 0) / recentSummaries.length
          ),
        }
      : null;

  return {
    entryCount: entries.length,
    totalLoggedMinutes: breakdown.totalLoggedMinutes,
    unloggedMinutes: breakdown.unloggedMinutes,
    productivityMinutes: breakdown.productivityMinutes,
    necessaryMinutes: breakdown.necessaryMinutes,
    funMinutes: breakdown.funMinutes,
    wasteMinutes: breakdown.wasteMinutes,
    currentProductivityPct: breakdown.productivityPct,
    topWasteBlocks: wasteBlocks,
    topFunBlocks: funBlocks,
    largestDaytimeGap,
    peakProductivityPeriod,
    weeklyAvg,
  };
}

export function projectProductivityPct(
  snapshot: RoutineSnapshot,
  reclaimableMinutes: number
): number {
  const denom = Math.max(1, snapshot.totalLoggedMinutes);
  const projected = Math.round(
    ((snapshot.productivityMinutes + reclaimableMinutes) / denom) * 100
  );
  return Math.min(100, Math.max(snapshot.currentProductivityPct, projected));
}

export function buildLocalRoutineCoaching(
  snapshot: RoutineSnapshot
): RoutineCoachingAdvice {
  if (snapshot.entryCount === 0 && !snapshot.weeklyAvg) {
    return {
      summary:
        'Log a few activities on your 24h rail first (work, sleep/fresh up, leisure, or distractions) so ChronoPulse can analyze your routine.',
      reclaimableMinutes: 0,
      currentProductivityPct: 0,
      projectedProductivityPct: 0,
      reduceTargets: [],
      protectNote:
        'Keep logging Daily Necessities (sleeping, toothbrush, fresh up) separately so your focus metrics stay realistic.',
      sourceLabel: 'Local Routine Analyzer',
    };
  }

  const reduceTargets: RoutineReduceTarget[] = [];
  let reclaimableMinutes = 0;

  // 1. Target Waste blocks first (100% reclaimable)
  for (const w of snapshot.topWasteBlocks.slice(0, 2)) {
    const cut = Math.max(10, Math.round(w.minutes * 0.85));
    reclaimableMinutes += cut;
    reduceTargets.push({
      target: `"${w.title}" (${w.timeRange}, ${w.minutes}m)`,
      cutMinutes: cut,
      action:
        snapshot.peakProductivityPeriod
          ? `Cut by ${cut}m and shift into a focused creative/deep-work sprint (your peak window is ${snapshot.peakProductivityPeriod}).`
          : `Replace ${cut}m of this drift with a single-goal 25m focus or creative sketching block.`,
    });
  }

  // 2. If Waste is minimal or Fun > 2.5h, suggest trimming longest Fun block mildly
  if (snapshot.funMinutes > 150 && snapshot.topFunBlocks.length > 0 && reduceTargets.length < 3) {
    const topFun = snapshot.topFunBlocks[0];
    const cut = Math.min(60, Math.round(topFun.minutes * 0.3));
    if (cut >= 15) {
      reclaimableMinutes += cut;
      reduceTargets.push({
        target: `Trim "${topFun.title}" (${topFun.timeRange}, ${topFun.minutes}m)`,
        cutMinutes: cut,
        action: `Cap leisure at ${topFun.minutes - cut}m to unlock ${cut}m for skill-building or creative output.`,
      });
    }
  }

  // 3. Target large unlogged daytime drift gaps (if logged entries exist)
  if (
    snapshot.largestDaytimeGap &&
    snapshot.largestDaytimeGap.minutes >= 45 &&
    reduceTargets.length < 3
  ) {
    const gap = snapshot.largestDaytimeGap;
    const capture = Math.min(60, Math.round(gap.minutes * 0.5));
    reduceTargets.push({
      target: `Unlogged daytime gap (${gap.timeRange}, ${gap.minutes}m)`,
      cutMinutes: capture,
      action: `Audit or structure ${capture}m of this unlogged block—even a 30m Pomodoro turns drift into visible progress.`,
    });
    if (reclaimableMinutes === 0) {
      reclaimableMinutes = capture;
    }
  }

  const projectedProductivityPct = projectProductivityPct(snapshot, reclaimableMinutes);

  let summary: string;
  if (snapshot.wasteMinutes > 0) {
    summary = `Reducing ${snapshot.wasteMinutes}m of Time Waste${
      snapshot.peakProductivityPeriod
        ? ` and leaning into your ${snapshot.peakProductivityPeriod} peak`
        : ''
    } can lift your Productivity & Creativity from ${snapshot.currentProductivityPct}% toward ${projectedProductivityPct}%.`;
  } else if (reduceTargets.length > 0) {
    summary = `Zero waste logged in the last 24h—reclaiming ${reclaimableMinutes}m from long leisure or unlogged daytime gaps can raise Productivity toward ${projectedProductivityPct}%.`;
  } else {
    summary = `Strong routine balance (${snapshot.currentProductivityPct}% Productivity across logged time). Protect your momentum and log any late-day drift to keep accuracy high.`;
  }

  const protectNote =
    snapshot.necessaryMinutes > 0
      ? `Protected ${snapshot.necessaryMinutes}m of Daily Necessities (sleep, hygiene, meals)—never sacrifice essentials for short-term output.`
      : 'Tip: Log sleeping, toothbrush, and fresh-up under Daily Necessities so AI never mislabels rest or hygiene as wasted time.';

  return {
    summary,
    reclaimableMinutes,
    currentProductivityPct: snapshot.currentProductivityPct,
    projectedProductivityPct,
    reduceTargets,
    protectNote,
    sourceLabel: 'Local Routine Analyzer',
  };
}

export function formatCategoryMinutesSummary(snapshot: RoutineSnapshot): Record<ActivityCategory, number> {
  return {
    PRODUCTIVITY: snapshot.productivityMinutes,
    NECESSARY: snapshot.necessaryMinutes,
    FUN: snapshot.funMinutes,
    WASTE: snapshot.wasteMinutes,
  };
}
