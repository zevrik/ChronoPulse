import { startOfHour, subDays } from 'date-fns';
import {
  DEFAULT_COACHING_GOALS,
  type ActivityCategory,
  type CoachingGoal,
  type ContextLabel,
  type DailySummary,
  type HourlyMetricRecord,
  type RoutineSignatureRecord,
  type TimelineEntry,
} from '../types/chrono';
import { calculateExactPercentages, toDateKey } from './timeBoundary';

export interface HourlySlice {
  id: string; // `${dateKey}-${hour}`
  dateKey: string;
  weekday: number;
  hour: number;
  minutes: number;
}

export interface HeatmapCell {
  weekday: number; // 0..6 (Sun..Sat)
  hour: number; // 0..23
  productivityMinutes: number;
  totalMinutes: number;
  intensity: number; // 0..1
}

export interface DetectedRoutine {
  key: string;
  label: string;
  category: ActivityCategory;
  contextLabel?: ContextLabel | null;
  typicalTimeLabel: string;
  statement: string;
  occurrences: number;
  avgDurationMinutes: number;
}

export interface PeriodStats {
  label: string;
  daysCount: number;
  avgLoggedMinutes: number;
  productivityPct: number;
  necessaryPct: number;
  funPct: number;
  wastePct: number;
  avgProductivityMinutes: number;
  avgWasteMinutes: number;
  avgIdleMinutes: number;
  avgLongestSessionMinutes: number;
}

export interface PeriodComparison {
  mode: 'week' | 'month';
  current: PeriodStats;
  previous: PeriodStats;
  productivityDeltaPct: number;
  wasteDeltaPct: number;
  idleDeltaMinutes: number;
  longestSessionDeltaMinutes: number;
}

export interface GoalEvaluation {
  goal: CoachingGoal;
  actualMinutesPerDay: number;
  attainmentPct: number; // 0..100+
  status: 'exceeded' | 'on_track' | 'needs_focus';
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const MONDAY_FIRST_WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];

export function formatMinutesAsTimeOfDay(minutesOfDay: number): string {
  const normalized = ((Math.round(minutesOfDay) % 1440) + 1440) % 1440;
  const h24 = Math.floor(normalized / 60);
  const mins = normalized % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(mins).padStart(2, '0')} ${period}`;
}

export function inferContextLabel(title: string): ContextLabel | null {
  const lower = title.trim().toLowerCase();
  if (!lower) return null;

  if (/\b(study|lecture|course|exam|homework|read docs|tutorial|learn)\b/.test(lower)) {
    return 'study';
  }
  if (/\b(chronopulse|side project|portfolio|hackathon|prototype|open source)\b/.test(lower)) {
    return 'project';
  }
  if (/\b(sleep|sleeping|toothbrush|fresh|shower|bath|gym|workout|doctor|medicine|walk|meditat)\b/.test(lower)) {
    return 'health';
  }
  if (/\b(api|code|coding|meeting|deploy|sprint|client|work|ticket|jira|pr|review|bug)\b/.test(lower)) {
    return 'work';
  }
  if (/\b(movie|film|family|friend|dinner|lunch|breakfast|grocer|laundry|clean|game|chill)\b/.test(lower)) {
    return 'personal';
  }
  return null;
}

export function splitIntervalByHour(
  startTimestamp: number,
  endTimestamp: number
): HourlySlice[] {
  if (endTimestamp <= startTimestamp) return [];

  const slices: HourlySlice[] = [];
  let cursor = startTimestamp;

  while (cursor < endTimestamp) {
    const hourStart = startOfHour(new Date(cursor)).getTime();
    const nextHour = hourStart + 3_600_000;
    const sliceEnd = Math.min(endTimestamp, nextHour);
    const minutes = Math.round((sliceEnd - cursor) / 60_000);

    if (minutes > 0) {
      const d = new Date(cursor);
      const dateKey = toDateKey(cursor);
      const hour = d.getHours();
      slices.push({
        id: `${dateKey}-${hour}`,
        dateKey,
        weekday: d.getDay(),
        hour,
        minutes,
      });
    }

    cursor = sliceEnd;
  }

  return slices;
}

export function computeLongestProductiveSession(entries: TimelineEntry[]): number {
  const prod = entries
    .filter((e) => e.category === 'PRODUCTIVITY')
    .sort((a, b) => a.startTimestamp - b.startTimestamp);

  if (prod.length === 0) return 0;

  let longest = 0;
  let currentStart = prod[0].startTimestamp;
  let currentEnd = prod[0].endTimestamp;

  for (let i = 1; i < prod.length; i += 1) {
    const next = prod[i];
    // Merge adjacent productive blocks separated by <= 5 minutes
    if (next.startTimestamp - currentEnd <= 5 * 60_000) {
      currentEnd = Math.max(currentEnd, next.endTimestamp);
    } else {
      longest = Math.max(longest, Math.round((currentEnd - currentStart) / 60_000));
      currentStart = next.startTimestamp;
      currentEnd = next.endTimestamp;
    }
  }
  longest = Math.max(longest, Math.round((currentEnd - currentStart) / 60_000));
  return longest;
}

export function computeWeekdayHourHeatmap(
  hourlyMetrics: HourlyMetricRecord[],
  liveEntries: TimelineEntry[],
  contextFilter: ContextLabel | 'all' = 'all'
): {
  cells: HeatmapCell[];
  maxProductivityMinutes: number;
  peakSlot: { weekdayLabel: string; hourLabel: string; minutes: number } | null;
} {
  // Accumulate matrix [weekday 0..6][hour 0..23]
  const prodMatrix: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0));
  const totalMatrix: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0));
  const coveredDateHours = new Set<string>();

  if (contextFilter === 'all') {
    for (const metric of hourlyMetrics) {
      coveredDateHours.add(metric.id);
      prodMatrix[metric.weekday][metric.hour] += metric.productivityMinutes;
      totalMatrix[metric.weekday][metric.hour] +=
        metric.productivityMinutes +
        metric.necessaryMinutes +
        metric.funMinutes +
        metric.wasteMinutes;
    }
  }

  // Merge live entries (all entries when filtering by context, or uncovered slots when 'all')
  for (const entry of liveEntries) {
    if (contextFilter !== 'all' && entry.contextLabel !== contextFilter) {
      continue;
    }
    const slices = splitIntervalByHour(entry.startTimestamp, entry.endTimestamp);
    for (const slice of slices) {
      if (contextFilter === 'all' && coveredDateHours.has(slice.id)) {
        continue;
      }
      totalMatrix[slice.weekday][slice.hour] += slice.minutes;
      if (entry.category === 'PRODUCTIVITY') {
        prodMatrix[slice.weekday][slice.hour] += slice.minutes;
      }
    }
  }

  // Also include contextMinutes from persisted hourlyMetrics when filtering by context
  if (contextFilter !== 'all') {
    for (const metric of hourlyMetrics) {
      const ctxMins = metric.contextMinutes?.[contextFilter] ?? 0;
      if (ctxMins > 0) {
        // Attribute proportional productivity share in that hour
        const totalInHour =
          metric.productivityMinutes +
          metric.necessaryMinutes +
          metric.funMinutes +
          metric.wasteMinutes;
        const prodRatio = totalInHour > 0 ? metric.productivityMinutes / totalInHour : 0;
        prodMatrix[metric.weekday][metric.hour] += Math.round(ctxMins * prodRatio);
        totalMatrix[metric.weekday][metric.hour] += ctxMins;
      }
    }
  }

  let maxProd = 0;
  let peak: { weekdayLabel: string; hourLabel: string; minutes: number } | null = null;

  for (let w = 0; w < 7; w += 1) {
    for (let h = 0; h < 24; h += 1) {
      const mins = prodMatrix[w][h];
      if (mins > maxProd) {
        maxProd = mins;
        peak = {
          weekdayLabel: WEEKDAY_SHORT[w],
          hourLabel: formatMinutesAsTimeOfDay(h * 60),
          minutes: mins,
        };
      }
    }
  }

  const cells: HeatmapCell[] = [];
  for (const w of MONDAY_FIRST_WEEKDAYS) {
    for (let h = 0; h < 24; h += 1) {
      const prod = prodMatrix[w][h];
      cells.push({
        weekday: w,
        hour: h,
        productivityMinutes: prod,
        totalMinutes: totalMatrix[w][h],
        intensity: maxProd > 0 ? prod / maxProd : 0,
      });
    }
  }

  return { cells, maxProductivityMinutes: maxProd, peakSlot: peak };
}

export function detectRecurringRoutines(
  signatures: RoutineSignatureRecord[],
  liveEntries: TimelineEntry[],
  contextFilter: ContextLabel | 'all' = 'all'
): DetectedRoutine[] {
  const map = new Map<
    string,
    {
      displayLabel: string;
      category: ActivityCategory;
      contextLabel?: ContextLabel | null;
      totalStartMins: number;
      totalDurationMins: number;
      occurrences: number;
    }
  >();

  for (const sig of signatures) {
    if (contextFilter !== 'all' && sig.contextLabel !== contextFilter) continue;
    map.set(sig.signatureKey, {
      displayLabel: sig.displayLabel,
      category: sig.category,
      contextLabel: sig.contextLabel,
      totalStartMins: sig.avgStartMinutesOfDay * sig.occurrences,
      totalDurationMins: sig.avgDurationMinutes * sig.occurrences,
      occurrences: sig.occurrences,
    });
  }

  // Merge any live entries if signatures store hasn't been populated for them yet
  for (const entry of liveEntries) {
    if (contextFilter !== 'all' && entry.contextLabel !== contextFilter) continue;
    const normalized = entry.title.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!normalized) continue;
    const d = new Date(entry.startTimestamp);
    const hourBucket = d.getHours();
    const key = `${normalized}::${hourBucket}`;
    if (!map.has(key)) {
      const startMins = d.getHours() * 60 + d.getMinutes();
      map.set(key, {
        displayLabel: entry.title.trim(),
        category: entry.category,
        contextLabel: entry.contextLabel,
        totalStartMins: startMins,
        totalDurationMins: entry.durationMinutes,
        occurrences: 1,
      });
    }
  }

  return Array.from(map.entries())
    .map(([key, item]) => {
      const avgStart = Math.round(item.totalStartMins / item.occurrences);
      const avgDur = Math.round(item.totalDurationMins / item.occurrences);
      const typicalTimeLabel = formatMinutesAsTimeOfDay(avgStart);
      const cleanLabel =
        item.displayLabel.charAt(0).toUpperCase() + item.displayLabel.slice(1);
      return {
        key,
        label: cleanLabel,
        category: item.category,
        contextLabel: item.contextLabel,
        typicalTimeLabel,
        statement: `${cleanLabel} starts around ${typicalTimeLabel}`,
        occurrences: item.occurrences,
        avgDurationMinutes: avgDur,
      };
    })
    .filter((r) => r.occurrences >= 2)
    .sort((a, b) => b.occurrences - a.occurrences || b.avgDurationMinutes - a.avgDurationMinutes)
    .slice(0, 6);
}

function summarizePeriodBucket(
  label: string,
  days: DailySummary[],
  contextFilter: ContextLabel | 'all'
): PeriodStats {
  if (days.length === 0) {
    return {
      label,
      daysCount: 0,
      avgLoggedMinutes: 0,
      productivityPct: 0,
      necessaryPct: 0,
      funPct: 0,
      wastePct: 0,
      avgProductivityMinutes: 0,
      avgWasteMinutes: 0,
      avgIdleMinutes: 0,
      avgLongestSessionMinutes: 0,
    };
  }

  let prod = 0;
  let nec = 0;
  let fun = 0;
  let waste = 0;
  let idle = 0;
  let longestSum = 0;

  for (const day of days) {
    if (contextFilter === 'all') {
      prod += day.productivityMinutes;
      nec += day.necessaryMinutes ?? 0;
      fun += day.funMinutes;
      waste += day.wasteMinutes;
    } else {
      const ctxMins = day.contextMinutes?.[contextFilter] ?? 0;
      const totalDay = Math.max(1, day.totalLoggedMinutes);
      prod += Math.round((day.productivityMinutes / totalDay) * ctxMins);
      nec += Math.round(((day.necessaryMinutes ?? 0) / totalDay) * ctxMins);
      fun += Math.round((day.funMinutes / totalDay) * ctxMins);
      waste += Math.round((day.wasteMinutes / totalDay) * ctxMins);
    }
    idle += day.idleMinutes ?? Math.max(0, 1440 - day.totalLoggedMinutes);
    longestSum += day.longestProductiveSessionMinutes ?? 0;
  }

  const pct = calculateExactPercentages(prod, fun, waste, nec);
  const n = days.length;
  return {
    label,
    daysCount: n,
    avgLoggedMinutes: Math.round((prod + nec + fun + waste) / n),
    productivityPct: pct.productivityPct,
    necessaryPct: pct.necessaryPct,
    funPct: pct.funPct,
    wastePct: pct.wastePct,
    avgProductivityMinutes: Math.round(prod / n),
    avgWasteMinutes: Math.round(waste / n),
    avgIdleMinutes: Math.round(idle / n),
    avgLongestSessionMinutes: Math.round(longestSum / n),
  };
}

export function comparePeriods(
  summaries: DailySummary[],
  mode: 'week' | 'month',
  nowMs: number = Date.now(),
  contextFilter: ContextLabel | 'all' = 'all'
): PeriodComparison {
  const windowDays = mode === 'week' ? 7 : 30;
  const currentStartKey = toDateKey(subDays(new Date(nowMs), windowDays).getTime());
  const previousStartKey = toDateKey(subDays(new Date(nowMs), windowDays * 2).getTime());

  const currentDays = summaries.filter((d) => d.dateKey >= currentStartKey);
  const previousDays = summaries.filter(
    (d) => d.dateKey >= previousStartKey && d.dateKey < currentStartKey
  );

  const current = summarizePeriodBucket(
    mode === 'week' ? 'This Week (7d)' : 'This Month (30d)',
    currentDays,
    contextFilter
  );
  const previous = summarizePeriodBucket(
    mode === 'week' ? 'Last Week (prev 7d)' : 'Last Month (prev 30d)',
    previousDays,
    contextFilter
  );

  return {
    mode,
    current,
    previous,
    productivityDeltaPct: current.productivityPct - previous.productivityPct,
    wasteDeltaPct: current.wastePct - previous.wastePct,
    idleDeltaMinutes: current.avgIdleMinutes - previous.avgIdleMinutes,
    longestSessionDeltaMinutes:
      current.avgLongestSessionMinutes - previous.avgLongestSessionMinutes,
  };
}

export function evaluateGoalProgress(
  goals: CoachingGoal[] = DEFAULT_COACHING_GOALS,
  summaries: DailySummary[],
  liveEntries: TimelineEntry[],
  nowMs: number = Date.now()
): GoalEvaluation[] {
  const activeGoals = goals.filter((g) => g.enabled);
  const todayKey = toDateKey(nowMs);

  // Use last 6 archived days + today's live entries (or archived days if today has none)
  const todayEntries = liveEntries.filter((e) => toDateKey(e.endTimestamp) === todayKey);
  const todayTotals: Record<ActivityCategory, number> = {
    PRODUCTIVITY: 0,
    NECESSARY: 0,
    FUN: 0,
    WASTE: 0,
  };
  for (const entry of todayEntries) {
    todayTotals[entry.category] += entry.durationMinutes;
  }

  const recentPast = summaries.filter((s) => s.dateKey < todayKey).slice(0, 6);
  const includeToday = todayEntries.length > 0;
  const totalDays = recentPast.length + (includeToday ? 1 : 0);

  return activeGoals.map((goal) => {
    let sumMins = includeToday ? todayTotals[goal.category] : 0;
    for (const day of recentPast) {
      if (goal.category === 'PRODUCTIVITY') sumMins += day.productivityMinutes;
      else if (goal.category === 'NECESSARY') sumMins += day.necessaryMinutes ?? 0;
      else if (goal.category === 'FUN') sumMins += day.funMinutes;
      else if (goal.category === 'WASTE') sumMins += day.wasteMinutes;
    }

    const actualMinutesPerDay = totalDays > 0 ? Math.round(sumMins / totalDays) : 0;

    let attainmentPct = 0;
    let status: GoalEvaluation['status'] = 'needs_focus';

    if (goal.direction === 'at_least') {
      attainmentPct =
        goal.targetMinutesPerDay > 0
          ? Math.round((actualMinutesPerDay / goal.targetMinutesPerDay) * 100)
          : 100;
      if (attainmentPct >= 100) status = 'exceeded';
      else if (attainmentPct >= 75) status = 'on_track';
      else status = 'needs_focus';
    } else {
      // 'at_most' cap (e.g. Waste <= 30m/day)
      if (actualMinutesPerDay <= goal.targetMinutesPerDay) {
        attainmentPct = 100;
        status = actualMinutesPerDay <= goal.targetMinutesPerDay * 0.6 ? 'exceeded' : 'on_track';
      } else {
        attainmentPct = Math.max(
          0,
          Math.round((goal.targetMinutesPerDay / actualMinutesPerDay) * 100)
        );
        status = 'needs_focus';
      }
    }

    return {
      goal,
      actualMinutesPerDay,
      attainmentPct,
      status,
    };
  });
}
