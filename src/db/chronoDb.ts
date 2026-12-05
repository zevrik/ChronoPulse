import Dexie, { type EntityTable } from 'dexie';
import type {
  ActivityCacheRecord,
  AppSettingsRecord,
  DailySummary,
  HourlyMetricRecord,
  RoutineSignatureRecord,
  TimelineEntry,
} from '../types/chrono';

export class ChronoPulseDatabase extends Dexie {
  timelineEntries!: EntityTable<TimelineEntry, 'id'>;
  dailySummaries!: EntityTable<DailySummary, 'dateKey'>;
  activityCache!: EntityTable<ActivityCacheRecord, 'phraseHash'>;
  settings!: EntityTable<AppSettingsRecord, 'id'>;
  hourlyMetrics!: EntityTable<HourlyMetricRecord, 'id'>;
  routineSignatures!: EntityTable<RoutineSignatureRecord, 'signatureKey'>;

  constructor(dbName = 'ChronoPulseDB') {
    super(dbName);
    this.version(1).stores({
      timelineEntries: 'id, startTimestamp, endTimestamp, rolledUpDate, category',
      dailySummaries: 'dateKey, calculatedAt',
      activityCache: 'phraseHash, normalizedPhrase, updatedAt',
      settings: 'id',
    });

    this.version(2).stores({
      timelineEntries: 'id, startTimestamp, endTimestamp, rolledUpDate, category, contextLabel',
      dailySummaries: 'dateKey, calculatedAt',
      activityCache: 'phraseHash, normalizedPhrase, updatedAt',
      settings: 'id',
      hourlyMetrics: 'id, dateKey, weekday, hour',
      routineSignatures: 'signatureKey, normalizedPhrase, hourBucket, occurrences, lastSeenDateKey',
    });
  }
}

export const chronoDb = new ChronoPulseDatabase();
