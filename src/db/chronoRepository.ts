import type { ChronoPulseDatabase } from './chronoDb';
import { chronoDb } from './chronoDb';
import type {
  ActivityCacheRecord,
  ActivityCategory,
  AppSettingsRecord,
  DailySummary,
  TimelineEntry,
} from '../types/chrono';
import {
  buildDailySummaryFromCategoryMinutes,
  DEFAULT_PRUNE_HOURS,
  ROLLING_WINDOW_MS,
  splitIntervalByCalendarDay,
  toDateKey,
} from '../utils/timeBoundary';

export const DEFAULT_SETTINGS: AppSettingsRecord = {
  id: 'singleton',
  theme: 'dark',
  lastRollupDateKey: null,
  geminiApiKeys: [],
  cloudModel: 'gemini-3.1-flash-lite',
  trendModel: 'gemini-3.8-flash',
  autoPruneHours: DEFAULT_PRUNE_HOURS,
  updatedAt: 0,
};

export function normalizePhrase(phrase: string): string {
  return phrase.trim().toLowerCase().replace(/\s+/g, ' ');
}

export async function computePhraseHash(phrase: string): Promise<string> {
  const normalized = normalizePhrase(phrase);
  if (typeof globalThis.crypto?.subtle !== 'undefined') {
    const encoded = new TextEncoder().encode(normalized);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic FNV-1a hex if SubtleCrypto is unavailable
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export async function getOrInitSettings(
  db: ChronoPulseDatabase = chronoDb
): Promise<AppSettingsRecord> {
  const existing = await db.settings.get('singleton');
  if (existing) {
    return existing;
  }

  const initial: AppSettingsRecord = {
    ...DEFAULT_SETTINGS,
    updatedAt: Date.now(),
  };
  await db.settings.put(initial);
  return initial;
}

export async function updateSettings(
  patch: Partial<Omit<AppSettingsRecord, 'id'>>,
  db: ChronoPulseDatabase = chronoDb
): Promise<AppSettingsRecord> {
  const current = await getOrInitSettings(db);
  const next: AppSettingsRecord = {
    ...current,
    ...patch,
    id: 'singleton',
    updatedAt: Date.now(),
  };
  await db.settings.put(next);
  return next;
}

/**
 * Strict 24-hour rolling query:
 * Returns only entries where endTimestamp >= (nowMs - 86400000), sorted chronologically.
 */
export async function getRolling24hEntries(
  nowMs: number = Date.now(),
  db: ChronoPulseDatabase = chronoDb
): Promise<TimelineEntry[]> {
  const cutoff = nowMs - ROLLING_WINDOW_MS;
  return db.timelineEntries
    .where('endTimestamp')
    .aboveOrEqual(cutoff)
    .sortBy('startTimestamp');
}

/**
 * Recomputes dailySummaries for one or more past calendar days (dateKey < todayKey)
 * from all timelineEntries intersecting those dates.
 */
export async function recomputeSummariesForDateKeys(
  dateKeys: string[],
  nowMs: number = Date.now(),
  db: ChronoPulseDatabase = chronoDb
): Promise<DailySummary[]> {
  const todayKey = toDateKey(nowMs);
  const pastDateKeys = Array.from(new Set(dateKeys)).filter((key) => key < todayKey);
  if (pastDateKeys.length === 0) return [];

  const targetSet = new Set(pastDateKeys);
  const allEntries = await db.timelineEntries.toArray();

  const perDayTotals = new Map<string, Record<ActivityCategory, number>>();
  for (const key of pastDateKeys) {
    perDayTotals.set(key, { PRODUCTIVITY: 0, NECESSARY: 0, FUN: 0, WASTE: 0 });
  }

  for (const entry of allEntries) {
    const slices = splitIntervalByCalendarDay(entry.startTimestamp, entry.endTimestamp);
    for (const slice of slices) {
      const bucket = perDayTotals.get(slice.dateKey);
      if (bucket) {
        bucket[entry.category] += slice.minutes;
      }
    }
  }

  const committed: DailySummary[] = [];
  await db.transaction('rw', db.dailySummaries, db.timelineEntries, async () => {
    for (const dateKey of pastDateKeys) {
      const totals = perDayTotals.get(dateKey)!;
      const summary = buildDailySummaryFromCategoryMinutes(dateKey, totals, nowMs);
      await db.dailySummaries.put(summary);
      committed.push(summary);
    }

    // Mark entries whose entire span falls strictly before today as rolledUp
    for (const entry of allEntries) {
      const entryEndKey = toDateKey(entry.endTimestamp);
      const entrySlices = splitIntervalByCalendarDay(entry.startTimestamp, entry.endTimestamp);
      const touchesTarget = entrySlices.some((slice) => targetSet.has(slice.dateKey));
      if (touchesTarget && entryEndKey < todayKey && entry.rolledUpDate !== entryEndKey) {
        await db.timelineEntries.update(entry.id, { rolledUpDate: entryEndKey });
      }
    }
  });

  return committed;
}

export interface UpsertTimelineEntryInput {
  id?: string;
  startTimestamp: number;
  endTimestamp: number;
  title: string;
  category: ActivityCategory;
  aiReasoning?: string;
}

export async function upsertTimelineEntry(
  input: UpsertTimelineEntryInput,
  nowMs: number = Date.now(),
  db: ChronoPulseDatabase = chronoDb
): Promise<TimelineEntry> {
  if (input.endTimestamp <= input.startTimestamp) {
    throw new Error('End time must be after start time.');
  }

  const durationMinutes = Math.max(
    1,
    Math.round((input.endTimestamp - input.startTimestamp) / 60_000)
  );
  const entry: TimelineEntry = {
    id: input.id ?? globalThis.crypto.randomUUID(),
    startTimestamp: input.startTimestamp,
    endTimestamp: input.endTimestamp,
    durationMinutes,
    title: input.title.trim(),
    category: input.category,
    aiReasoning: input.aiReasoning?.trim() ?? 'Manual / local classification',
    rolledUpDate: null,
  };

  await db.timelineEntries.put(entry);

  // If entry touches any past calendar day (e.g. Yesterday), keep dailySummaries accurate.
  const slices = splitIntervalByCalendarDay(entry.startTimestamp, entry.endTimestamp);
  const todayKey = toDateKey(nowMs);
  const pastKeys = slices.map((s) => s.dateKey).filter((key) => key < todayKey);
  if (pastKeys.length > 0) {
    await recomputeSummariesForDateKeys(pastKeys, nowMs, db);
  }

  return entry;
}

export async function updateEntryCategory(
  id: string,
  category: ActivityCategory,
  nowMs: number = Date.now(),
  db: ChronoPulseDatabase = chronoDb
): Promise<TimelineEntry | null> {
  const existing = await db.timelineEntries.get(id);
  if (!existing) return null;

  const updated: TimelineEntry = {
    ...existing,
    category,
    aiReasoning: 'Manually overridden by user',
  };
  await db.timelineEntries.put(updated);

  // Learn user preference in activityCache for instant future resolution
  const normalized = normalizePhrase(existing.title);
  if (normalized) {
    const phraseHash = await computePhraseHash(normalized);
    const cacheEntry: ActivityCacheRecord = {
      phraseHash,
      normalizedPhrase: normalized,
      category,
      aiReasoning: 'Learned from user override',
      source: 'user',
      updatedAt: nowMs,
    };
    await db.activityCache.put(cacheEntry);
  }

  const slices = splitIntervalByCalendarDay(existing.startTimestamp, existing.endTimestamp);
  const todayKey = toDateKey(nowMs);
  const pastKeys = slices.map((s) => s.dateKey).filter((key) => key < todayKey);
  if (pastKeys.length > 0) {
    await recomputeSummariesForDateKeys(pastKeys, nowMs, db);
  }

  return updated;
}

export async function deleteTimelineEntry(
  id: string,
  nowMs: number = Date.now(),
  db: ChronoPulseDatabase = chronoDb
): Promise<void> {
  const existing = await db.timelineEntries.get(id);
  if (!existing) return;

  await db.timelineEntries.delete(id);

  const slices = splitIntervalByCalendarDay(existing.startTimestamp, existing.endTimestamp);
  const todayKey = toDateKey(nowMs);
  const pastKeys = slices.map((s) => s.dateKey).filter((key) => key < todayKey);
  if (pastKeys.length > 0) {
    await recomputeSummariesForDateKeys(pastKeys, nowMs, db);
  }
}

/**
 * Rolls up all completed past calendar days (dateKey < todayKey) that have
 * unrolled timeline entries or lack a dailySummaries record.
 */
export async function rollupCompletedDays(
  nowMs: number = Date.now(),
  db: ChronoPulseDatabase = chronoDb
): Promise<{
  rolledUpSummaries: DailySummary[];
  yesterdaySummary: DailySummary | null;
}> {
  const todayKey = toDateKey(nowMs);
  const yesterdayKey = toDateKey(nowMs - ROLLING_WINDOW_MS);
  const allEntries = await db.timelineEntries.toArray();
  const existingSummaries = await db.dailySummaries.toArray();
  const existingMap = new Map(existingSummaries.map((s) => [s.dateKey, s]));

  const pendingDateKeys = new Set<string>();
  for (const entry of allEntries) {
    const slices = splitIntervalByCalendarDay(entry.startTimestamp, entry.endTimestamp);
    for (const slice of slices) {
      if (slice.dateKey < todayKey) {
        if (entry.rolledUpDate === null || !existingMap.has(slice.dateKey)) {
          pendingDateKeys.add(slice.dateKey);
        }
      }
    }
  }

  const rolledUpSummaries = await recomputeSummariesForDateKeys(
    Array.from(pendingDateKeys),
    nowMs,
    db
  );

  await updateSettings({ lastRollupDateKey: todayKey }, db);

  const yesterdaySummary =
    rolledUpSummaries.find((s) => s.dateKey === yesterdayKey) ??
    (await db.dailySummaries.get(yesterdayKey)) ??
    null;

  return { rolledUpSummaries, yesterdaySummary };
}

/**
 * Safely prunes detailed timelineEntries older than pruneHours (default 48h)
 * ONLY when all calendar days covered by that entry are already committed in dailySummaries.
 */
export async function pruneAgedTimelineEntries(
  nowMs: number = Date.now(),
  pruneHours: number = DEFAULT_PRUNE_HOURS,
  db: ChronoPulseDatabase = chronoDb
): Promise<number> {
  const cutoff = nowMs - pruneHours * 3_600_000;
  const candidates = await db.timelineEntries
    .where('endTimestamp')
    .below(cutoff)
    .toArray();

  if (candidates.length === 0) return 0;

  const summaries = await db.dailySummaries.toArray();
  const committedKeys = new Set(summaries.map((s) => s.dateKey));
  const todayKey = toDateKey(nowMs);

  const idsToDelete: string[] = [];
  for (const entry of candidates) {
    const slices = splitIntervalByCalendarDay(entry.startTimestamp, entry.endTimestamp);
    const allPastDaysCommitted = slices.every(
      (slice) => slice.dateKey < todayKey && committedKeys.has(slice.dateKey)
    );
    if (allPastDaysCommitted) {
      idsToDelete.push(entry.id);
    }
  }

  if (idsToDelete.length > 0) {
    await db.timelineEntries.bulkDelete(idsToDelete);
  }

  return idsToDelete.length;
}

export async function getAllDailySummaries(
  db: ChronoPulseDatabase = chronoDb
): Promise<DailySummary[]> {
  return db.dailySummaries.orderBy('dateKey').reverse().toArray();
}

export async function lookupActivityCache(
  phrase: string,
  db: ChronoPulseDatabase = chronoDb
): Promise<ActivityCacheRecord | undefined> {
  const hash = await computePhraseHash(phrase);
  return db.activityCache.get(hash);
}

export async function saveActivityCache(
  phrase: string,
  category: ActivityCategory,
  aiReasoning: string,
  source: ActivityCacheRecord['source'],
  db: ChronoPulseDatabase = chronoDb
): Promise<ActivityCacheRecord> {
  const normalizedPhrase = normalizePhrase(phrase);
  const phraseHash = await computePhraseHash(normalizedPhrase);
  const record: ActivityCacheRecord = {
    phraseHash,
    normalizedPhrase,
    category,
    aiReasoning,
    source,
    updatedAt: Date.now(),
  };
  await db.activityCache.put(record);
  return record;
}
