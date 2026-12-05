import type { ChronoPulseDatabase } from './chronoDb';
import { chronoDb } from './chronoDb';
import {
  DEFAULT_COACHING_GOALS,
  type ActivityCacheRecord,
  type ActivityCategory,
  type AppSettingsRecord,
  type ContextLabel,
  type DailySummary,
  type HourlyMetricRecord,
  type RoutineSignatureRecord,
  type TimelineEntry,
} from '../types/chrono';
import {
  computeLongestProductiveSession,
  splitIntervalByHour,
} from '../utils/analyticsEngine';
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
  coachingGoals: DEFAULT_COACHING_GOALS,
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
    if (!existing.coachingGoals || existing.coachingGoals.length === 0) {
      const upgraded = { ...existing, coachingGoals: DEFAULT_COACHING_GOALS };
      await db.settings.put(upgraded);
      return upgraded;
    }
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

async function recordRoutineSignature(
  entry: TimelineEntry,
  db: ChronoPulseDatabase
): Promise<void> {
  const normalized = normalizePhrase(entry.title);
  if (!normalized) return;

  const startDate = new Date(entry.startTimestamp);
  const hourBucket = startDate.getHours();
  const startMinutesOfDay = startDate.getHours() * 60 + startDate.getMinutes();
  const dateKey = toDateKey(entry.startTimestamp);
  const signatureKey = `${normalized}::${hourBucket}`;

  const existing = await db.routineSignatures.get(signatureKey);
  if (!existing) {
    const record: RoutineSignatureRecord = {
      signatureKey,
      normalizedPhrase: normalized,
      displayLabel: entry.title.trim(),
      category: entry.category,
      contextLabel: entry.contextLabel ?? null,
      hourBucket,
      avgStartMinutesOfDay: startMinutesOfDay,
      avgDurationMinutes: entry.durationMinutes,
      occurrences: 1,
      lastSeenDateKey: dateKey,
    };
    await db.routineSignatures.put(record);
    return;
  }

  if (existing.lastSeenDateKey === dateKey) {
    // Update same-day metadata without inflating occurrence count
    await db.routineSignatures.put({
      ...existing,
      category: entry.category,
      contextLabel: entry.contextLabel ?? existing.contextLabel ?? null,
      avgStartMinutesOfDay: startMinutesOfDay,
      avgDurationMinutes: entry.durationMinutes,
    });
    return;
  }

  const nextCount = existing.occurrences + 1;
  await db.routineSignatures.put({
    ...existing,
    category: entry.category,
    contextLabel: entry.contextLabel ?? existing.contextLabel ?? null,
    avgStartMinutesOfDay: Math.round(
      (existing.avgStartMinutesOfDay * existing.occurrences + startMinutesOfDay) / nextCount
    ),
    avgDurationMinutes: Math.round(
      (existing.avgDurationMinutes * existing.occurrences + entry.durationMinutes) / nextCount
    ),
    occurrences: nextCount,
    lastSeenDateKey: dateKey,
  });
}

/**
 * Recomputes dailySummaries and hourlyMetrics for one or more past calendar days (dateKey < todayKey)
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
  const perDayContext = new Map<string, Partial<Record<ContextLabel, number>>>();
  const perDayEntries = new Map<string, TimelineEntry[]>();
  const hourlyMap = new Map<string, HourlyMetricRecord>();

  for (const key of pastDateKeys) {
    perDayTotals.set(key, { PRODUCTIVITY: 0, NECESSARY: 0, FUN: 0, WASTE: 0 });
    perDayContext.set(key, {});
    perDayEntries.set(key, []);
  }

  for (const entry of allEntries) {
    const slices = splitIntervalByCalendarDay(entry.startTimestamp, entry.endTimestamp);
    for (const slice of slices) {
      const bucket = perDayTotals.get(slice.dateKey);
      if (bucket) {
        bucket[entry.category] += slice.minutes;

        if (entry.contextLabel) {
          const ctxBucket = perDayContext.get(slice.dateKey)!;
          ctxBucket[entry.contextLabel] = (ctxBucket[entry.contextLabel] ?? 0) + slice.minutes;
        }

        perDayEntries.get(slice.dateKey)!.push({
          ...entry,
          startTimestamp: slice.startTimestamp,
          endTimestamp: slice.endTimestamp,
          durationMinutes: slice.minutes,
        });
      }
    }

    const hourSlices = splitIntervalByHour(entry.startTimestamp, entry.endTimestamp);
    for (const hSlice of hourSlices) {
      if (!targetSet.has(hSlice.dateKey)) continue;
      let rec = hourlyMap.get(hSlice.id);
      if (!rec) {
        rec = {
          id: hSlice.id,
          dateKey: hSlice.dateKey,
          weekday: hSlice.weekday,
          hour: hSlice.hour,
          productivityMinutes: 0,
          necessaryMinutes: 0,
          funMinutes: 0,
          wasteMinutes: 0,
          contextMinutes: {},
        };
        hourlyMap.set(hSlice.id, rec);
      }

      if (entry.category === 'PRODUCTIVITY') rec.productivityMinutes += hSlice.minutes;
      else if (entry.category === 'NECESSARY') rec.necessaryMinutes += hSlice.minutes;
      else if (entry.category === 'FUN') rec.funMinutes += hSlice.minutes;
      else if (entry.category === 'WASTE') rec.wasteMinutes += hSlice.minutes;

      if (entry.contextLabel) {
        rec.contextMinutes = rec.contextMinutes ?? {};
        rec.contextMinutes[entry.contextLabel] =
          (rec.contextMinutes[entry.contextLabel] ?? 0) + hSlice.minutes;
      }
    }
  }

  const committed: DailySummary[] = [];
  await db.transaction(
    'rw',
    db.dailySummaries,
    db.timelineEntries,
    db.hourlyMetrics,
    async () => {
      for (const dateKey of pastDateKeys) {
        const totals = perDayTotals.get(dateKey)!;
        const baseSummary = buildDailySummaryFromCategoryMinutes(dateKey, totals, nowMs);
        const dayEntries = perDayEntries.get(dateKey) ?? [];
        const longestProductiveSessionMinutes = computeLongestProductiveSession(dayEntries);
        const idleMinutes = Math.max(0, 1440 - baseSummary.totalLoggedMinutes);

        const summary: DailySummary = {
          ...baseSummary,
          longestProductiveSessionMinutes,
          idleMinutes,
          contextMinutes: perDayContext.get(dateKey) ?? {},
        };
        await db.dailySummaries.put(summary);
        committed.push(summary);

        // Refresh hourlyMetrics rows for this past dateKey cleanly
        await db.hourlyMetrics.where('dateKey').equals(dateKey).delete();
      }

      const hourlyRows = Array.from(hourlyMap.values());
      if (hourlyRows.length > 0) {
        await db.hourlyMetrics.bulkPut(hourlyRows);
      }

      for (const entry of allEntries) {
        const entryEndKey = toDateKey(entry.endTimestamp);
        const entrySlices = splitIntervalByCalendarDay(entry.startTimestamp, entry.endTimestamp);
        const touchesTarget = entrySlices.some((slice) => targetSet.has(slice.dateKey));
        if (touchesTarget && entryEndKey < todayKey && entry.rolledUpDate !== entryEndKey) {
          await db.timelineEntries.update(entry.id, { rolledUpDate: entryEndKey });
        }
      }
    }
  );

  return committed;
}

export interface UpsertTimelineEntryInput {
  id?: string;
  startTimestamp: number;
  endTimestamp: number;
  title: string;
  category: ActivityCategory;
  contextLabel?: ContextLabel | null;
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
    contextLabel: input.contextLabel ?? null,
    aiReasoning: input.aiReasoning?.trim() ?? 'Manual / local classification',
    rolledUpDate: null,
  };

  await db.timelineEntries.put(entry);
  await recordRoutineSignature(entry, db);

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
  await recordRoutineSignature(updated, db);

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

export async function updateEntryContextLabel(
  id: string,
  contextLabel: ContextLabel | null,
  nowMs: number = Date.now(),
  db: ChronoPulseDatabase = chronoDb
): Promise<TimelineEntry | null> {
  const existing = await db.timelineEntries.get(id);
  if (!existing) return null;

  const updated: TimelineEntry = {
    ...existing,
    contextLabel,
  };
  await db.timelineEntries.put(updated);
  await recordRoutineSignature(updated, db);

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

/**
 * Permanently wipes ALL locally stored ChronoPulse data across every IndexedDB
 * store (timelineEntries, dailySummaries, activityCache, hourlyMetrics,
 * routineSignatures, settings) and browser localStorage keys. Cannot be undone.
 */
export async function clearAllLocalData(
  db: ChronoPulseDatabase = chronoDb
): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.timelineEntries,
      db.dailySummaries,
      db.activityCache,
      db.hourlyMetrics,
      db.routineSignatures,
      db.settings,
    ],
    async () => {
      await Promise.all([
        db.timelineEntries.clear(),
        db.dailySummaries.clear(),
        db.activityCache.clear(),
        db.hourlyMetrics.clear(),
        db.routineSignatures.clear(),
        db.settings.clear(),
      ]);

      await db.settings.put({
        ...DEFAULT_SETTINGS,
        coachingGoals: DEFAULT_COACHING_GOALS,
        updatedAt: Date.now(),
      });
    }
  );

  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem('chronopulse.theme');
    window.localStorage.removeItem('chronopulse.geminiKey');
    window.localStorage.removeItem('chronopulse.onboarded');
  }
}
