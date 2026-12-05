import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { ChronoPulseDatabase } from './chronoDb';
import {
  clearAllLocalData,
  getRolling24hEntries,
  pruneAgedTimelineEntries,
  rollupCompletedDays,
  updateEntryCategory,
  upsertTimelineEntry,
} from './chronoRepository';
import { buildBackupJson, buildDailySummariesCsv, restoreBackupJson } from './backupService';
import { ROLLING_WINDOW_MS } from '../utils/timeBoundary';

describe('ChronoPulse IndexedDB lifecycle', () => {
  let db: ChronoPulseDatabase;

  beforeEach(async () => {
    db = new ChronoPulseDatabase(`ChronoPulseTest_${Math.random().toString(36).slice(2)}`);
    await db.open();
  });

  it('strictly excludes entries older than 24 hours from live rolling query', async () => {
    const now = new Date(2026, 11, 5, 15, 0, 0, 0).getTime();

    // Ended 24h + 1m ago -> MUST NOT appear in rolling 24h view
    await upsertTimelineEntry(
      {
        id: 'expired',
        startTimestamp: now - ROLLING_WINDOW_MS - 61 * 60_000,
        endTimestamp: now - ROLLING_WINDOW_MS - 1 * 60_000,
        title: 'Yesterday old task',
        category: 'WASTE',
      },
      now,
      db
    );

    // Ended 23h 59m ago -> MUST appear in rolling 24h view
    await upsertTimelineEntry(
      {
        id: 'active',
        startTimestamp: now - ROLLING_WINDOW_MS - 30 * 60_000,
        endTimestamp: now - ROLLING_WINDOW_MS + 60_000,
        title: 'Still in 24h window',
        category: 'PRODUCTIVITY',
      },
      now,
      db
    );

    const liveEntries = await getRolling24hEntries(now, db);
    expect(liveEntries.map((e) => e.id)).toEqual(['active']);
  });

  it('rolls up completed days across midnight into dailySummaries without task titles', async () => {
    const now = new Date(2026, 11, 5, 8, 30, 0, 0).getTime();

    // Cross-midnight entry: Dec 4 23:00 -> Dec 5 01:00 (60m on Dec 4, 60m on Dec 5)
    await upsertTimelineEntry(
      {
        id: 'cross-midnight',
        startTimestamp: new Date(2026, 11, 4, 23, 0, 0, 0).getTime(),
        endTimestamp: new Date(2026, 11, 5, 1, 0, 0, 0).getTime(),
        title: 'Late night coding',
        category: 'PRODUCTIVITY',
      },
      now,
      db
    );

    // Dec 4 20:00 -> 21:00 FUN (60m on Dec 4)
    await upsertTimelineEntry(
      {
        id: 'dec4-fun',
        startTimestamp: new Date(2026, 11, 4, 20, 0, 0, 0).getTime(),
        endTimestamp: new Date(2026, 11, 4, 21, 0, 0, 0).getTime(),
        title: 'Watch movie',
        category: 'FUN',
      },
      now,
      db
    );

    const { yesterdaySummary } = await rollupCompletedDays(now, db);
    expect(yesterdaySummary).not.toBeNull();
    expect(yesterdaySummary!.dateKey).toBe('2026-12-04');
    expect(yesterdaySummary!.productivityMinutes).toBe(60);
    expect(yesterdaySummary!.funMinutes).toBe(60);
    expect(yesterdaySummary!.wasteMinutes).toBe(0);
    expect(yesterdaySummary!.productivityPct).toBe(50);
    expect(yesterdaySummary!.funPct).toBe(50);
    expect('title' in yesterdaySummary!).toBe(false);
  });

  it('only prunes >48h entries after dailySummaries is safely committed', async () => {
    const now = new Date(2026, 11, 5, 15, 0, 0, 0).getTime();

    // Put raw entry directly (50h ago) WITHOUT running rollup first
    await db.timelineEntries.put({
      id: 'old-unrolled',
      startTimestamp: now - 52 * 3_600_000,
      endTimestamp: now - 50 * 3_600_000,
      durationMinutes: 120,
      title: 'Unrolled work',
      category: 'PRODUCTIVITY',
      aiReasoning: 'test',
      rolledUpDate: null,
    });

    // Must NOT delete because dailySummaries doesn't have that day yet
    const prunedBeforeRollup = await pruneAgedTimelineEntries(now, 48, db);
    expect(prunedBeforeRollup).toBe(0);
    expect(await db.timelineEntries.count()).toBe(1);

    // Now run rollup, then prune
    await rollupCompletedDays(now, db);
    const prunedAfterRollup = await pruneAgedTimelineEntries(now, 48, db);
    expect(prunedAfterRollup).toBe(1);
    expect(await db.timelineEntries.count()).toBe(0);
    expect(await db.dailySummaries.count()).toBe(1);
  });

  it('exports JSON (omitting API keys) + CSV and restores atomically', async () => {
    const now = new Date(2026, 11, 5, 15, 0, 0, 0).getTime();
    await db.settings.put({
      id: 'singleton',
      theme: 'dark',
      lastRollupDateKey: '2026-12-05',
      geminiApiKeys: ['SECRET_BYOK_KEY'],
      cloudModel: 'gemini-3.1-flash-lite',
      trendModel: 'gemini-3.8-flash',
      autoPruneHours: 48,
      updatedAt: now,
    });

    const created = await upsertTimelineEntry(
      {
        startTimestamp: now - 60 * 60_000,
        endTimestamp: now,
        title: 'Write unit tests',
        category: 'PRODUCTIVITY',
      },
      now,
      db
    );
    await updateEntryCategory(created.id, 'FUN', now, db);

    const backup = await buildBackupJson(db);
    expect(JSON.stringify(backup)).not.toContain('SECRET_BYOK_KEY');
    expect(backup.timelineEntries).toHaveLength(1);
    expect(backup.activityCache).toHaveLength(1);

    const csv = await buildDailySummariesCsv(db);
    expect(csv.split('\n')[0]).toContain('dateKey,totalLoggedMinutes');

    // Wipe and restore into a fresh DB
    const targetDb = new ChronoPulseDatabase(`ChronoPulseRestore_${Math.random().toString(36).slice(2)}`);
    await targetDb.open();
    const restored = await restoreBackupJson(JSON.stringify(backup), targetDb);
    expect(restored.entriesRestored).toBe(1);
    expect(restored.cacheRestored).toBe(1);
    expect((await targetDb.timelineEntries.toArray())[0]?.category).toBe('FUN');
  });

  it('permanently clears all local IndexedDB stores via clearAllLocalData', async () => {
    const now = new Date(2026, 11, 5, 15, 0, 0, 0).getTime();
    await upsertTimelineEntry(
      {
        startTimestamp: new Date(2026, 11, 4, 10, 0, 0, 0).getTime(),
        endTimestamp: new Date(2026, 11, 4, 11, 0, 0, 0).getTime(),
        title: 'Yesterday deep work',
        category: 'PRODUCTIVITY',
      },
      now,
      db
    );
    await db.settings.put({
      id: 'singleton',
      theme: 'light',
      lastRollupDateKey: '2026-12-05',
      geminiApiKeys: ['AIza-test'],
      cloudModel: 'gemini-3.1-flash-lite',
      trendModel: 'gemini-3.8-flash',
      autoPruneHours: 48,
      updatedAt: now,
    });

    await clearAllLocalData(db);

    expect(await db.timelineEntries.count()).toBe(0);
    expect(await db.dailySummaries.count()).toBe(0);
    expect(await db.activityCache.count()).toBe(0);
    expect(await db.hourlyMetrics.count()).toBe(0);
    expect(await db.routineSignatures.count()).toBe(0);
    const settings = await db.settings.get('singleton');
    expect(settings?.geminiApiKeys).toEqual([]);
    expect(settings?.lastRollupDateKey).toBeNull();
  });
});
