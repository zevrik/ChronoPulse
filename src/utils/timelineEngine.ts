import { addDays, format, startOfDay } from 'date-fns';
import type { TimelineEntry } from '../types/chrono';
import { ROLLING_WINDOW_MS } from './timeBoundary';

export interface ParsedTimeRange {
  startMinutes: number;
  endMinutes: number;
  crossesMidnight: boolean;
}

export type TimelineRailItem =
  | {
      type: 'entry';
      id: string;
      entry: TimelineEntry;
      clippedStart: number;
      clippedEnd: number;
      isPartialAtCutoff: boolean;
    }
  | {
      type: 'gap';
      id: string;
      startTimestamp: number;
      endTimestamp: number;
      durationMinutes: number;
    }
  | {
      type: 'midnight';
      id: string;
      timestamp: number;
      dateLabel: string;
    };

function parseSingleTimeToken(token: string): number | null {
  const cleaned = token.trim().toLowerCase();
  const match = cleaned.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!match) return null;

  let hours = Number(match[1]);
  const minutes = match[2] ? Number(match[2]) : 0;
  const meridiem = match[3];

  if (Number.isNaN(hours) || Number.isNaN(minutes) || minutes < 0 || minutes > 59) {
    return null;
  }

  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === 'pm' && hours !== 12) hours += 12;
    if (meridiem === 'am' && hours === 12) hours = 0;
  } else if (hours < 0 || hours > 23) {
    return null;
  }

  return hours * 60 + minutes;
}

/**
 * Parses natural time ranges such as:
 * - "2:00 PM - 3:30 PM"
 * - "14:00 - 15:15"
 * - "11:30pm to 1:15am"
 */
export function parseTimeRangeExpression(input: string): ParsedTimeRange | null {
  const parts = input.split(/\s*(?:-|–|—|\bto\b)\s*/i);
  if (parts.length !== 2) return null;

  const startMinutes = parseSingleTimeToken(parts[0]);
  const endMinutes = parseSingleTimeToken(parts[1]);
  if (startMinutes === null || endMinutes === null) return null;
  if (startMinutes === endMinutes) return null;

  return {
    startMinutes,
    endMinutes,
    crossesMidnight: endMinutes < startMinutes,
  };
}

export function minutesToHHmm(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hrs = Math.floor(normalized / 60);
  const mins = normalized % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function hhmmToMinutes(hhmm: string): number | null {
  const match = hhmm.trim().match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;
  const hrs = Number(match[1]);
  const mins = Number(match[2]);
  if (hrs < 0 || hrs > 23 || mins < 0 || mins > 59) return null;
  return hrs * 60 + mins;
}

/**
 * Converts a YYYY-MM-DD date key plus HH:mm start/end times into epoch timestamps.
 * Automatically rolls endTimestamp onto the next day when end <= start (cross-midnight).
 */
export function resolveComposerTimestamps(
  dateKey: string,
  startHHmm: string,
  endHHmm: string
): { startTimestamp: number; endTimestamp: number; crossesMidnight: boolean } | null {
  const dateParts = dateKey.split('-').map(Number);
  if (dateParts.length !== 3 || dateParts.some(Number.isNaN)) return null;

  const startMins = hhmmToMinutes(startHHmm);
  const endMins = hhmmToMinutes(endHHmm);
  if (startMins === null || endMins === null || startMins === endMins) return null;

  const [year, month, day] = dateParts;
  const baseDay = new Date(year, month - 1, day, 0, 0, 0, 0);
  const startTimestamp = baseDay.getTime() + startMins * 60_000;

  const crossesMidnight = endMins < startMins;
  const endBase = crossesMidnight ? addDays(baseDay, 1) : baseDay;
  const endTimestamp = endBase.getTime() + endMins * 60_000;

  return {
    startTimestamp,
    endTimestamp,
    crossesMidnight,
  };
}

export function findOverlappingEntries(
  startTimestamp: number,
  endTimestamp: number,
  existingEntries: TimelineEntry[],
  ignoreId?: string
): TimelineEntry[] {
  return existingEntries.filter((entry) => {
    if (ignoreId && entry.id === ignoreId) return false;
    return entry.startTimestamp < endTimestamp && entry.endTimestamp > startTimestamp;
  });
}

/**
 * Builds a continuous chronological sequence spanning [nowMs - 24h, nowMs],
 * ordered from newest (Now) at the top down to oldest (Now - 24h) at the bottom,
 * interleaving unlogged gaps (>= minGapMinutes) and the 12:00 AM midnight divider.
 */
export function buildContinuousTimelineItems(
  entries: TimelineEntry[],
  nowMs: number,
  minGapMinutes = 15
): TimelineRailItem[] {
  const windowStart = nowMs - ROLLING_WINDOW_MS;
  const windowEnd = nowMs;

  // Clip entries to [windowStart, windowEnd] and sort chronologically ascending first
  const clipped = entries
    .map((entry) => {
      const clippedStart = Math.max(entry.startTimestamp, windowStart);
      const clippedEnd = Math.min(entry.endTimestamp, windowEnd);
      return {
        entry,
        clippedStart,
        clippedEnd,
        isPartialAtCutoff: entry.startTimestamp < windowStart && entry.endTimestamp > windowStart,
      };
    })
    .filter((item) => item.clippedEnd > item.clippedStart)
    .sort((a, b) => a.clippedStart - b.clippedStart || a.clippedEnd - b.clippedEnd);

  // Build ascending chronological items (entries + gaps)
  const ascendingItems: TimelineRailItem[] = [];
  let cursor = windowStart;

  for (const item of clipped) {
    const gapMs = item.clippedStart - cursor;
    const gapMins = Math.floor(gapMs / 60_000);
    if (gapMins >= minGapMinutes) {
      ascendingItems.push({
        type: 'gap',
        id: `gap-${cursor}-${item.clippedStart}`,
        startTimestamp: cursor,
        endTimestamp: item.clippedStart,
        durationMinutes: gapMins,
      });
    }

    ascendingItems.push({
      type: 'entry',
      id: item.entry.id,
      entry: item.entry,
      clippedStart: item.clippedStart,
      clippedEnd: item.clippedEnd,
      isPartialAtCutoff: item.isPartialAtCutoff,
    });

    if (item.clippedEnd > cursor) {
      cursor = item.clippedEnd;
    }
  }

  // Trailing gap up to Now
  const trailingGapMins = Math.floor((windowEnd - cursor) / 60_000);
  if (trailingGapMins >= minGapMinutes) {
    ascendingItems.push({
      type: 'gap',
      id: `gap-${cursor}-${windowEnd}`,
      startTimestamp: cursor,
      endTimestamp: windowEnd,
      durationMinutes: trailingGapMins,
    });
  }

  // Insert 12:00 AM midnight divider(s) strictly within (windowStart, windowEnd)
  const todayMidnight = startOfDay(new Date(windowEnd)).getTime();
  const midnightCandidates = [todayMidnight, addDays(new Date(todayMidnight), -1).getTime()].filter(
    (ts) => ts > windowStart && ts < windowEnd
  );

  for (const midnightTs of midnightCandidates) {
    const midnightItem: TimelineRailItem = {
      type: 'midnight',
      id: `midnight-${midnightTs}`,
      timestamp: midnightTs,
      dateLabel: format(new Date(midnightTs), 'EEE, MMM d'),
    };

    // Place midnight right before the first item whose start/anchor is >= midnightTs
    const insertIdx = ascendingItems.findIndex((it) => {
      const anchor =
        it.type === 'entry'
          ? it.clippedStart
          : it.type === 'gap'
            ? it.startTimestamp
            : it.timestamp;
      return anchor >= midnightTs;
    });

    if (insertIdx === -1) {
      ascendingItems.push(midnightItem);
    } else {
      ascendingItems.splice(insertIdx, 0, midnightItem);
    }
  }

  // Reverse so Live Edge (Now) sits at the top and Now - 24h sits at the bottom
  return ascendingItems.reverse();
}
