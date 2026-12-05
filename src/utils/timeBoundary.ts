import { addDays, format, startOfDay } from 'date-fns';
import type { ActivityCategory, DailySummary, TimelineEntry } from '../types/chrono';

export const ROLLING_WINDOW_MS = 24 * 60 * 60 * 1000; // 86,400,000 ms
export const DEFAULT_PRUNE_HOURS = 48;

export interface DayIntervalSlice {
  dateKey: string;
  startTimestamp: number;
  endTimestamp: number;
  minutes: number;
}

export interface LiveWindowBreakdown {
  windowStartMs: number;
  windowEndMs: number;
  totalLoggedMinutes: number;
  unloggedMinutes: number;
  productivityMinutes: number;
  necessaryMinutes: number;
  funMinutes: number;
  wasteMinutes: number;
  productivityPct: number;
  necessaryPct: number;
  funPct: number;
  wastePct: number;
}

export function toDateKey(timestamp: number): string {
  return format(new Date(timestamp), 'yyyy-MM-dd');
}

/**
 * Splits a timestamp interval across local calendar midnight boundaries.
 * Ensures cross-midnight tasks (e.g. 11:00 PM - 2:00 AM) credit exact minutes
 * to each calendar day without losing or double-counting minutes.
 */
export function splitIntervalByCalendarDay(
  startTimestamp: number,
  endTimestamp: number
): DayIntervalSlice[] {
  if (!Number.isFinite(startTimestamp) || !Number.isFinite(endTimestamp)) {
    return [];
  }
  if (endTimestamp <= startTimestamp) {
    return [];
  }

  const slices: DayIntervalSlice[] = [];
  let cursor = startTimestamp;

  while (cursor < endTimestamp) {
    const dayStart = startOfDay(new Date(cursor)).getTime();
    const nextMidnight = addDays(new Date(dayStart), 1).getTime();
    const sliceEnd = Math.min(endTimestamp, nextMidnight);
    const sliceMinutes = Math.round((sliceEnd - cursor) / 60_000);

    if (sliceMinutes > 0) {
      slices.push({
        dateKey: toDateKey(cursor),
        startTimestamp: cursor,
        endTimestamp: sliceEnd,
        minutes: sliceMinutes,
      });
    }

    cursor = sliceEnd;
  }

  return slices;
}

function apportionLargestRemainder<K extends string>(
  entries: Array<{ key: K; value: number }>
): Record<K, number> {
  const safe = entries.map((item) => ({
    key: item.key,
    val: Math.max(0, item.value),
  }));
  const total = safe.reduce((sum, item) => sum + item.val, 0);

  const out = {} as Record<K, number>;
  if (total === 0) {
    for (const item of safe) {
      out[item.key] = 0;
    }
    return out;
  }

  const floors = safe.map((item) => {
    const exact = (item.val / total) * 100;
    return {
      key: item.key,
      floor: Math.floor(exact),
      remainder: exact - Math.floor(exact),
    };
  });

  let remaining = 100 - floors.reduce((sum, item) => sum + item.floor, 0);
  const sorted = [...floors].sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; i < sorted.length && remaining > 0; i += 1) {
    sorted[i].floor += 1;
    remaining -= 1;
  }

  for (const item of floors) {
    out[item.key] = item.floor;
  }
  return out;
}

/**
 * Computes integer percentages using Largest Remainder Method (Hamilton)
 * so non-empty totals always sum strictly to 100%.
 */
export function calculateExactPercentages(
  productivityMinutes: number,
  funMinutes: number,
  wasteMinutes: number,
  necessaryMinutes: number = 0
): {
  productivityPct: number;
  necessaryPct: number;
  funPct: number;
  wastePct: number;
} {
  return apportionLargestRemainder([
    { key: 'productivityPct' as const, value: productivityMinutes },
    { key: 'necessaryPct' as const, value: necessaryMinutes },
    { key: 'funPct' as const, value: funMinutes },
    { key: 'wastePct' as const, value: wasteMinutes },
  ]);
}

/**
 * Computes exact integer percentages summing strictly to 100% across
 * all 5 buckets (Productivity, Necessary, Fun, Waste, Unlogged) for Full 24h Window mode.
 */
export function calculateFull24hWindowPercentages(
  productivityMinutes: number,
  funMinutes: number,
  wasteMinutes: number,
  unloggedMinutes: number,
  necessaryMinutes: number = 0
): {
  productivityPct: number;
  necessaryPct: number;
  funPct: number;
  wastePct: number;
  unloggedPct: number;
} {
  const total =
    Math.max(0, productivityMinutes) +
    Math.max(0, necessaryMinutes) +
    Math.max(0, funMinutes) +
    Math.max(0, wasteMinutes) +
    Math.max(0, unloggedMinutes);

  if (total === 0) {
    return {
      productivityPct: 0,
      necessaryPct: 0,
      funPct: 0,
      wastePct: 0,
      unloggedPct: 100,
    };
  }

  return apportionLargestRemainder([
    { key: 'productivityPct' as const, value: productivityMinutes },
    { key: 'necessaryPct' as const, value: necessaryMinutes },
    { key: 'funPct' as const, value: funMinutes },
    { key: 'wastePct' as const, value: wasteMinutes },
    { key: 'unloggedPct' as const, value: unloggedMinutes },
  ]);
}

export interface StripSegment {
  id: string;
  category: ActivityCategory | 'UNLOGGED';
  startTimestamp: number;
  endTimestamp: number;
  widthPct: number;
  title?: string;
}

export function build24hProportionStrip(
  entries: TimelineEntry[],
  nowMs: number
): {
  segments: StripSegment[];
  midnightOffsetPct: number | null;
} {
  const windowStart = nowMs - ROLLING_WINDOW_MS;
  const windowEnd = nowMs;
  const totalMs = ROLLING_WINDOW_MS;

  const clipped = entries
    .map((entry) => ({
      entry,
      start: Math.max(entry.startTimestamp, windowStart),
      end: Math.min(entry.endTimestamp, windowEnd),
    }))
    .filter((item) => item.end > item.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const segments: StripSegment[] = [];
  let cursor = windowStart;

  for (const item of clipped) {
    if (item.start > cursor) {
      segments.push({
        id: `strip-gap-${cursor}-${item.start}`,
        category: 'UNLOGGED',
        startTimestamp: cursor,
        endTimestamp: item.start,
        widthPct: ((item.start - cursor) / totalMs) * 100,
      });
    }

    const segStart = Math.max(cursor, item.start);
    if (item.end > segStart) {
      segments.push({
        id: `strip-entry-${item.entry.id}-${segStart}`,
        category: item.entry.category,
        startTimestamp: segStart,
        endTimestamp: item.end,
        widthPct: ((item.end - segStart) / totalMs) * 100,
        title: item.entry.title,
      });
      cursor = item.end;
    }
  }

  if (cursor < windowEnd) {
    segments.push({
      id: `strip-gap-${cursor}-${windowEnd}`,
      category: 'UNLOGGED',
      startTimestamp: cursor,
      endTimestamp: windowEnd,
      widthPct: ((windowEnd - cursor) / totalMs) * 100,
    });
  }

  const todayMidnight = startOfDay(new Date(windowEnd)).getTime();
  const midnightOffsetPct =
    todayMidnight > windowStart && todayMidnight < windowEnd
      ? ((todayMidnight - windowStart) / totalMs) * 100
      : null;

  return { segments, midnightOffsetPct };
}

export function buildDailySummaryFromCategoryMinutes(
  dateKey: string,
  totals: Partial<Record<ActivityCategory, number>>,
  calculatedAt: number = Date.now()
): DailySummary {
  const productivityMinutes = Math.max(0, Math.round(totals.PRODUCTIVITY ?? 0));
  const necessaryMinutes = Math.max(0, Math.round(totals.NECESSARY ?? 0));
  const funMinutes = Math.max(0, Math.round(totals.FUN ?? 0));
  const wasteMinutes = Math.max(0, Math.round(totals.WASTE ?? 0));
  const totalLoggedMinutes =
    productivityMinutes + necessaryMinutes + funMinutes + wasteMinutes;

  const { productivityPct, necessaryPct, funPct, wastePct } =
    calculateExactPercentages(
      productivityMinutes,
      funMinutes,
      wasteMinutes,
      necessaryMinutes
    );

  return {
    dateKey,
    totalLoggedMinutes,
    productivityMinutes,
    necessaryMinutes,
    funMinutes,
    wasteMinutes,
    productivityPct,
    necessaryPct,
    funPct,
    wastePct,
    calculatedAt,
  };
}

/**
 * Computes clipped live 24-hour category minutes and percentages strictly within
 * [nowMs - 86400000, nowMs].
 */
export function computeLive24hTotals(
  entries: TimelineEntry[],
  nowMs: number = Date.now()
): LiveWindowBreakdown {
  const windowEndMs = nowMs;
  const windowStartMs = nowMs - ROLLING_WINDOW_MS;

  const totals: Record<ActivityCategory, number> = {
    PRODUCTIVITY: 0,
    NECESSARY: 0,
    FUN: 0,
    WASTE: 0,
  };

  for (const entry of entries) {
    const clippedStart = Math.max(entry.startTimestamp, windowStartMs);
    const clippedEnd = Math.min(entry.endTimestamp, windowEndMs);
    if (clippedEnd <= clippedStart) continue;

    const clippedMinutes = Math.round((clippedEnd - clippedStart) / 60_000);
    totals[entry.category] += clippedMinutes;
  }

  const totalLoggedMinutes = Math.min(
    1440,
    totals.PRODUCTIVITY + totals.NECESSARY + totals.FUN + totals.WASTE
  );
  const unloggedMinutes = Math.max(0, 1440 - totalLoggedMinutes);
  const { productivityPct, necessaryPct, funPct, wastePct } =
    calculateExactPercentages(
      totals.PRODUCTIVITY,
      totals.FUN,
      totals.WASTE,
      totals.NECESSARY
    );

  return {
    windowStartMs,
    windowEndMs,
    totalLoggedMinutes,
    unloggedMinutes,
    productivityMinutes: totals.PRODUCTIVITY,
    necessaryMinutes: totals.NECESSARY,
    funMinutes: totals.FUN,
    wasteMinutes: totals.WASTE,
    productivityPct,
    necessaryPct,
    funPct,
    wastePct,
  };
}
