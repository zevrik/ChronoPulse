import { describe, expect, it } from 'vitest';
import type { DailySummary, TimelineEntry } from '../types/chrono';
import { buildLocalRoutineCoaching, buildRoutineSnapshot } from './routineAnalyzer';

describe('routineAnalyzer', () => {
  it('identifies Waste blocks and daytime gaps to reduce while protecting Daily Necessities', () => {
    const now = new Date(2026, 11, 5, 17, 0, 0, 0).getTime();
    const entries: TimelineEntry[] = [
      {
        id: 'sleep',
        startTimestamp: new Date(2026, 11, 5, 0, 0, 0, 0).getTime(),
        endTimestamp: new Date(2026, 11, 5, 7, 0, 0, 0).getTime(),
        durationMinutes: 420,
        title: 'Sleeping',
        category: 'NECESSARY',
        aiReasoning: 'test',
        rolledUpDate: null,
      },
      {
        id: 'brush',
        startTimestamp: new Date(2026, 11, 5, 7, 0, 0, 0).getTime(),
        endTimestamp: new Date(2026, 11, 5, 7, 30, 0, 0).getTime(),
        durationMinutes: 30,
        title: 'Toothbrush & fresh up',
        category: 'NECESSARY',
        aiReasoning: 'test',
        rolledUpDate: null,
      },
      {
        id: 'deep-work',
        startTimestamp: new Date(2026, 11, 5, 9, 0, 0, 0).getTime(),
        endTimestamp: new Date(2026, 11, 5, 12, 0, 0, 0).getTime(),
        durationMinutes: 180,
        title: 'Build ChronoPulse features',
        category: 'PRODUCTIVITY',
        aiReasoning: 'test',
        rolledUpDate: null,
      },
      {
        id: 'reels',
        startTimestamp: new Date(2026, 11, 5, 15, 30, 0, 0).getTime(),
        endTimestamp: new Date(2026, 11, 5, 16, 30, 0, 0).getTime(),
        durationMinutes: 60,
        title: 'Scrolled reels endlessly',
        category: 'WASTE',
        aiReasoning: 'test',
        rolledUpDate: null,
      },
    ];

    const summaries: DailySummary[] = [
      {
        dateKey: '2026-12-04',
        totalLoggedMinutes: 600,
        productivityMinutes: 240,
        necessaryMinutes: 240,
        funMinutes: 60,
        wasteMinutes: 60,
        productivityPct: 40,
        necessaryPct: 40,
        funPct: 10,
        wastePct: 10,
        calculatedAt: now,
      },
    ];

    const snapshot = buildRoutineSnapshot(entries, summaries, now);
    expect(snapshot.peakProductivityPeriod).toBe('Morning (05-12)');
    expect(snapshot.topWasteBlocks[0]?.title).toBe('Scrolled reels endlessly');

    const coaching = buildLocalRoutineCoaching(snapshot);
    expect(coaching.reclaimableMinutes).toBeGreaterThan(0);
    expect(coaching.projectedProductivityPct).toBeGreaterThan(coaching.currentProductivityPct);
    expect(coaching.reduceTargets.some((t) => t.target.includes('Scrolled reels'))).toBe(true);
    expect(coaching.reduceTargets.some((t) => t.target.includes('Sleeping'))).toBe(false);
    expect(coaching.protectNote).toContain('Protected 450m of Daily Necessities');
  });
});
