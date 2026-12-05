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
  funMinutes: number;
  wasteMinutes: number;
  productivityPct: number;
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

/**
 * Computes integer percentages using Largest Remainder Method (Hamilton)
 * so non-empty totals always sum strictly to 100%.
 */
export function calculateExactPercentages(
  productivityMinutes: number,
  funMinutes: number,
  wasteMinutes: number
): { productivityPct: number; funPct: number; wastePct: number } {
  const safeProd = Math.max(0, productivityMinutes);
  const safeFun = Math.max(0, funMinutes);
  const safeWaste = Math.max(0, wasteMinutes);
  const total = safeProd + safeFun + safeWaste;

  if (total === 0) {
    return { productivityPct: 0, funPct: 0, wastePct: 0 };
  }

  const raw = [
    { key: 'productivityPct' as const, exact: (safeProd / total) * 100 },
    { key: 'funPct' as const, exact: (safeFun / total) * 100 },
    { key: 'wastePct' as const, exact: (safeWaste / total) * 100 },
  ];

  const floors = raw.map((item) => ({
    key: item.key,
    floor: Math.floor(item.exact),
    remainder: item.exact - Math.floor(item.exact),
  }));

  let remaining = 100 - floors.reduce((sum, item) => sum + item.floor, 0);

  const sortedByRemainder = [...floors].sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; i < sortedByRemainder.length && remaining > 0; i += 1) {
    sortedByRemainder[i].floor += 1;
    remaining -= 1;
  }

  const result = {
    productivityPct: 0,
    funPct: 0,
    wastePct: 0,
  };

  for (const item of floors) {
    result[item.key] = item.floor;
  }

  return result;
}

/**
 * Computes exact integer percentages summing strictly to 100% across
 * all 4 buckets (Productivity, Fun, Waste, Unlogged) for the Full 24h Window toggle.
 */
export function calculateFull24hWindowPercentages(
  productivityMinutes: number,
  funMinutes: number,
  wasteMinutes: number,
  unloggedMinutes: number
): {
  productivityPct: number;
  funPct: number;
  wastePct: number;
  unloggedPct: number;
} {
  const safe = [
    { key: 'productivityPct' as const, val: Math.max(0, productivityMinutes) },
    { key: 'funPct' as const, val: Math.max(0, funMinutes) },
    { key: 'wastePct' as const, val: Math.max(0, wasteMinutes) },
    { key: 'unloggedPct' as const, val: Math.max(0, unloggedMinutes) },
  ];
  const total = safe.reduce((sum, item) => sum + item.val, 0);
  if (total === 0) {
    return { productivityPct: 0, funPct: 0, wastePct: 0, unloggedPct: 100 };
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
  const byRemainder = [...floors].sort((a, b) => b.remainder - a.remainder);
  for (let i = 0; i < byRemainder.length && remaining > 0; i += 1) {
    byRemainder[i].floor += 1;
    remaining -= 1;
  }

  const out = {
    productivityPct: 0,
    funPct: 0,
    wastePct: 0,
    unloggedPct: 0,
  };
  for (const item of floors) {
    out[item.key] = item.floor;
  }
  return out;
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
  totals: Record<ActivityCategory, number>,
  calculatedAt: number = Date.now()
): DailySummary {
  const productivityMinutes = Math.max(0, Math.round(totals.PRODUCTIVITY));
  const funMinutes = Math.max(0, Math.round(totals.FUN));
  const wasteMinutes = Math.max(0, Math.round(totals.WASTE));
  const totalLoggedMinutes = productivityMinutes + funMinutes + wasteMinutes;

  const { productivityPct, funPct, wastePct } = calculateExactPercentages(
    productivityMinutes,
    funMinutes,
    wasteMinutes
  );

  return {
    dateKey,
    totalLoggedMinutes,
    productivityMinutes,
    funMinutes,
    wasteMinutes,
    productivityPct,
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
    totals.PRODUCTIVITY + totals.FUN + totals.WASTE
  );
  const unloggedMinutes = Math.max(0, 1440 - totalLoggedMinutes);
  const { productivityPct, funPct, wastePct } = calculateExactPercentages(
    totals.PRODUCTIVITY,
    totals.FUN,
    totals.WASTE
  );

  return {
    windowStartMs,
    windowEndMs,
    totalLoggedMinutes,
    unloggedMinutes,
    productivityMinutes: totals.PRODUCTIVITY,
    funMinutes: totals.FUN,
    wasteMinutes: totals.WASTE,
    productivityPct,
    funPct,
    wastePct,
  };
}
