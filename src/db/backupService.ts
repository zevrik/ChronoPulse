import type { ChronoPulseDatabase } from './chronoDb';
import { chronoDb } from './chronoDb';
import { DEFAULT_SETTINGS, getOrInitSettings } from './chronoRepository';
import type {
  ActivityCacheRecord,
  ActivityCategory,
  ChronoPulseBackupPayload,
  DailySummary,
  HourlyMetricRecord,
  RoutineSignatureRecord,
  TimelineEntry,
} from '../types/chrono';

const VALID_CATEGORIES = new Set<ActivityCategory>([
  'PRODUCTIVITY',
  'NECESSARY',
  'FUN',
  'WASTE',
]);

export async function buildBackupJson(
  db: ChronoPulseDatabase = chronoDb
): Promise<ChronoPulseBackupPayload> {
  const [
    timelineEntries,
    dailySummaries,
    activityCache,
    hourlyMetrics,
    routineSignatures,
    settings,
  ] = await Promise.all([
    db.timelineEntries.toArray(),
    db.dailySummaries.orderBy('dateKey').toArray(),
    db.activityCache.toArray(),
    db.hourlyMetrics.toArray(),
    db.routineSignatures.toArray(),
    getOrInitSettings(db),
  ]);

  const { geminiApiKeys: _omitKeys, ...safeSettings } = settings;

  return {
    schemaVersion: 1,
    exportedAt: Date.now(),
    app: 'ChronoPulse',
    timelineEntries,
    dailySummaries,
    activityCache,
    hourlyMetrics,
    routineSignatures,
    settings: safeSettings,
  };
}

export async function buildDailySummariesCsv(
  db: ChronoPulseDatabase = chronoDb
): Promise<string> {
  const summaries = await db.dailySummaries.orderBy('dateKey').toArray();
  const header = [
    'dateKey',
    'totalLoggedMinutes',
    'productivityMinutes',
    'necessaryMinutes',
    'funMinutes',
    'wasteMinutes',
    'productivityPct',
    'necessaryPct',
    'funPct',
    'wastePct',
    'longestProductiveSessionMinutes',
    'idleMinutes',
    'calculatedAt',
  ].join(',');

  const rows = summaries.map((row) =>
    [
      row.dateKey,
      row.totalLoggedMinutes,
      row.productivityMinutes,
      row.necessaryMinutes ?? 0,
      row.funMinutes,
      row.wasteMinutes,
      row.productivityPct,
      row.necessaryPct ?? 0,
      row.funPct,
      row.wastePct,
      row.longestProductiveSessionMinutes ?? 0,
      row.idleMinutes ?? Math.max(0, 1440 - row.totalLoggedMinutes),
      row.calculatedAt,
    ].join(',')
  );

  return [header, ...rows].join('\n');
}

function isValidTimelineEntry(item: unknown): item is TimelineEntry {
  if (!item || typeof item !== 'object') return false;
  const e = item as Record<string, unknown>;
  return (
    typeof e.id === 'string' &&
    typeof e.startTimestamp === 'number' &&
    typeof e.endTimestamp === 'number' &&
    e.endTimestamp > e.startTimestamp &&
    typeof e.durationMinutes === 'number' &&
    typeof e.title === 'string' &&
    typeof e.category === 'string' &&
    VALID_CATEGORIES.has(e.category as ActivityCategory) &&
    typeof e.aiReasoning === 'string' &&
    (e.rolledUpDate === null || typeof e.rolledUpDate === 'string')
  );
}

function normalizeDailySummary(item: unknown): DailySummary | null {
  if (!item || typeof item !== 'object') return null;
  const s = item as Record<string, unknown>;
  if (
    typeof s.dateKey !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(s.dateKey) ||
    typeof s.totalLoggedMinutes !== 'number' ||
    typeof s.productivityMinutes !== 'number' ||
    typeof s.funMinutes !== 'number' ||
    typeof s.wasteMinutes !== 'number' ||
    typeof s.productivityPct !== 'number' ||
    typeof s.funPct !== 'number' ||
    typeof s.wastePct !== 'number' ||
    typeof s.calculatedAt !== 'number'
  ) {
    return null;
  }

  return {
    dateKey: s.dateKey,
    totalLoggedMinutes: s.totalLoggedMinutes,
    productivityMinutes: s.productivityMinutes,
    necessaryMinutes: typeof s.necessaryMinutes === 'number' ? s.necessaryMinutes : 0,
    funMinutes: s.funMinutes,
    wasteMinutes: s.wasteMinutes,
    productivityPct: s.productivityPct,
    necessaryPct: typeof s.necessaryPct === 'number' ? s.necessaryPct : 0,
    funPct: s.funPct,
    wastePct: s.wastePct,
    longestProductiveSessionMinutes:
      typeof s.longestProductiveSessionMinutes === 'number'
        ? s.longestProductiveSessionMinutes
        : 0,
    idleMinutes:
      typeof s.idleMinutes === 'number'
        ? s.idleMinutes
        : Math.max(0, 1440 - s.totalLoggedMinutes),
    contextMinutes:
      s.contextMinutes && typeof s.contextMinutes === 'object'
        ? (s.contextMinutes as DailySummary['contextMinutes'])
        : {},
    calculatedAt: s.calculatedAt,
  };
}

function isValidCacheRecord(item: unknown): item is ActivityCacheRecord {
  if (!item || typeof item !== 'object') return false;
  const c = item as Record<string, unknown>;
  return (
    typeof c.phraseHash === 'string' &&
    typeof c.normalizedPhrase === 'string' &&
    typeof c.category === 'string' &&
    VALID_CATEGORIES.has(c.category as ActivityCategory) &&
    typeof c.aiReasoning === 'string' &&
    typeof c.updatedAt === 'number'
  );
}

export async function restoreBackupJson(
  rawJson: string,
  db: ChronoPulseDatabase = chronoDb
): Promise<{
  entriesRestored: number;
  summariesRestored: number;
  cacheRestored: number;
}> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON file.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup payload must be a JSON object.');
  }

  const payload = parsed as Record<string, unknown>;
  if (payload.app !== 'ChronoPulse' || payload.schemaVersion !== 1) {
    throw new Error('Unsupported backup format or schemaVersion.');
  }

  if (
    !Array.isArray(payload.timelineEntries) ||
    !Array.isArray(payload.dailySummaries) ||
    !Array.isArray(payload.activityCache)
  ) {
    throw new Error('Backup payload is missing required collections.');
  }

  const validEntries = payload.timelineEntries.filter(isValidTimelineEntry);
  const validSummaries = payload.dailySummaries
    .map(normalizeDailySummary)
    .filter((s): s is DailySummary => s !== null);
  const validCache = payload.activityCache.filter(isValidCacheRecord);

  if (validEntries.length !== payload.timelineEntries.length) {
    throw new Error('Backup contains malformed timelineEntries.');
  }
  if (validSummaries.length !== payload.dailySummaries.length) {
    throw new Error('Backup contains malformed dailySummaries.');
  }
  if (validCache.length !== payload.activityCache.length) {
    throw new Error('Backup contains malformed activityCache records.');
  }

  const incomingHourly = Array.isArray(payload.hourlyMetrics)
    ? (payload.hourlyMetrics as HourlyMetricRecord[])
    : [];
  const incomingRoutines = Array.isArray(payload.routineSignatures)
    ? (payload.routineSignatures as RoutineSignatureRecord[])
    : [];

  const existingSettings = await getOrInitSettings(db);
  const incomingSettings =
    payload.settings && typeof payload.settings === 'object'
      ? (payload.settings as Partial<typeof DEFAULT_SETTINGS>)
      : {};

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
      await db.timelineEntries.clear();
      await db.dailySummaries.clear();
      await db.activityCache.clear();
      await db.hourlyMetrics.clear();
      await db.routineSignatures.clear();

      if (validEntries.length > 0) {
        await db.timelineEntries.bulkPut(validEntries);
      }
      if (validSummaries.length > 0) {
        await db.dailySummaries.bulkPut(validSummaries);
      }
      if (validCache.length > 0) {
        await db.activityCache.bulkPut(validCache);
      }
      if (incomingHourly.length > 0) {
        await db.hourlyMetrics.bulkPut(incomingHourly);
      }
      if (incomingRoutines.length > 0) {
        await db.routineSignatures.bulkPut(incomingRoutines);
      }

      await db.settings.put({
        ...DEFAULT_SETTINGS,
        ...existingSettings,
        theme:
          incomingSettings.theme === 'light' || incomingSettings.theme === 'dark'
            ? incomingSettings.theme
            : existingSettings.theme,
        lastRollupDateKey:
          typeof incomingSettings.lastRollupDateKey === 'string' ||
          incomingSettings.lastRollupDateKey === null
            ? incomingSettings.lastRollupDateKey
            : existingSettings.lastRollupDateKey,
        autoPruneHours:
          typeof incomingSettings.autoPruneHours === 'number'
            ? incomingSettings.autoPruneHours
            : existingSettings.autoPruneHours,
        coachingGoals: Array.isArray(incomingSettings.coachingGoals)
          ? incomingSettings.coachingGoals
          : existingSettings.coachingGoals,
        id: 'singleton',
        updatedAt: Date.now(),
      });
    }
  );

  return {
    entriesRestored: validEntries.length,
    summariesRestored: validSummaries.length,
    cacheRestored: validCache.length,
  };
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
