import Dexie, { type EntityTable } from 'dexie';
import type {
  ActivityCacheRecord,
  AppSettingsRecord,
  DailySummary,
  TimelineEntry,
} from '../types/chrono';

export class ChronoPulseDatabase extends Dexie {
  timelineEntries!: EntityTable<TimelineEntry, 'id'>;
  dailySummaries!: EntityTable<DailySummary, 'dateKey'>;
  activityCache!: EntityTable<ActivityCacheRecord, 'phraseHash'>;
  settings!: EntityTable<AppSettingsRecord, 'id'>;

  constructor(dbName = 'ChronoPulseDB') {
    super(dbName);
    this.version(1).stores({
      timelineEntries: 'id, startTimestamp, endTimestamp, rolledUpDate, category',
      dailySummaries: 'dateKey, calculatedAt',
      activityCache: 'phraseHash, normalizedPhrase, updatedAt',
      settings: 'id',
    });
  }
}

export const chronoDb = new ChronoPulseDatabase();
