import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { classifyActivityWithHybridAi } from '../ai/geminiEngine';
import { ChronoPulseDatabase } from './chronoDb';
import {
  getOrInitSettings,
  getRolling24hEntries,
  rollupCompletedDays,
  upsertTimelineEntry,
} from './chronoRepository';
import { ROLLING_WINDOW_MS, toDateKey } from '../utils/timeBoundary';
import { resolveComposerTimestamps } from '../utils/timelineEngine';

describe('Phase 7 end-to-end time-boundary & midnight simulations', () => {
  let db: ChronoPulseDatabase;

  beforeEach(async () => {
    db = new ChronoPulseDatabase(`ChronoPulseE2E_${Math.random().toString(36).slice(2)}`);
    await db.open();
  });

  it('simulates 11:30 PM - 1:15 AM cross-midnight entry, 24h+1m expiration, and post-12:00 AM rollup', async () => {
    // User logs 11:30 PM (Dec 4) -> 1:15 AM (Dec 5)
    const range = resolveComposerTimestamps('2026-12-04', '23:30', '01:15');
    expect(range).not.toBeNull();

    const logNow = new Date(2026, 11, 5, 1, 20, 0, 0).getTime();
    await upsertTimelineEntry(
      {
        id: 'late-build',
        startTimestamp: range!.startTimestamp,
        endTimestamp: range!.endTimestamp,
        title: 'Shipped ChronoPulse build',
        category: 'PRODUCTIVITY',
      },
      logNow,
      db
    );

    // At 01:20 AM on Dec 5, first open after 12:00 AM triggers rollup
    const settingsBefore = await getOrInitSettings(db);
    expect(settingsBefore.lastRollupDateKey).toBeNull();

    const { yesterdaySummary } = await rollupCompletedDays(logNow, db);
    expect(yesterdaySummary?.dateKey).toBe('2026-12-04');
    expect(yesterdaySummary?.productivityMinutes).toBe(30); // 23:30 -> 00:00
    expect(yesterdaySummary?.productivityPct).toBe(100);

    const settingsAfter = await getOrInitSettings(db);
    expect(settingsAfter.lastRollupDateKey).toBe(toDateKey(logNow));

    // At 23h 59m after end (Dec 6, 01:14 AM) -> still visible on live 24h timeline
    const justInside24h = range!.endTimestamp + ROLLING_WINDOW_MS - 60_000;
    const activeAt2359 = await getRolling24hEntries(justInside24h, db);
    expect(activeAt2359).toHaveLength(1);

    // At 24h + 1m after end (Dec 6, 01:16 AM) -> drops off detailed timeline automatically
    const past24hPlus1m = range!.endTimestamp + ROLLING_WINDOW_MS + 60_000;
    const activeAfterCutoff = await getRolling24hEntries(past24hPlus1m, db);
    expect(activeAfterCutoff).toHaveLength(0);

    // Past-day archive retains Dec 4 and rolls Dec 5 cleanly without raw task details
    await rollupCompletedDays(past24hPlus1m, db);
    const dec5Summary = await db.dailySummaries.get('2026-12-05');
    expect(dec5Summary?.productivityMinutes).toBe(75); // 00:00 -> 01:15
    expect(dec5Summary?.productivityPct).toBe(100);
  });

  it('classifies offline via Chrome Built-in AI (window.LanguageModel) mock', async () => {
    const originalWindow = globalThis.window;
    const mockWindow = {
      LanguageModel: {
        availability: async () => 'available' as const,
        create: async () => ({
          prompt: async () =>
            JSON.stringify({
              category: 'FUN',
              reasoning: 'Evening cinema leisure',
            }),
          destroy: () => undefined,
        }),
      },
    };

    Object.defineProperty(globalThis, 'window', {
      value: mockWindow,
      configurable: true,
    });

    try {
      const result = await classifyActivityWithHybridAi('Attended live standup showcase', {
        apiKeys: [],
        db,
      });
      expect(result.engine).toBe('nano');
      expect(result.category).toBe('FUN');
      expect(result.aiReasoning).toContain('Gemini Nano');
    } finally {
      Object.defineProperty(globalThis, 'window', {
        value: originalWindow,
        configurable: true,
      });
    }
  });
});
