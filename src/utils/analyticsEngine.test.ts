import { describe, expect, it } from 'vitest';
import {
  DEFAULT_COACHING_GOALS,
  type DailySummary,
  type HourlyMetricRecord,
  type RoutineSignatureRecord,
  type TimelineEntry,
} from '../types/chrono';
import {
  comparePeriods,
  computeLongestProductiveSession,
  computeWeekdayHourHeatmap,
  detectRecurringRoutines,
  evaluateGoalProgress,
  inferContextLabel,
} from './analyticsEngine';

describe('analyticsEngine', () => {
  it('computes weekday x hour heatmap and detects peak productivity slot', () => {
    const metrics: HourlyMetricRecord[] = [
      {
        id: '2026-12-03-9',
        dateKey: '2026-12-03',
        weekday: 4, // Thu
        hour: 9,
        productivityMinutes: 60,
        necessaryMinutes: 0,
        funMinutes: 0,
        wasteMinutes: 0,
        contextMinutes: { work: 60 },
      },
      {
        id: '2026-12-04-9',
        dateKey: '2026-12-04',
        weekday: 5, // Fri
        hour: 9,
        productivityMinutes: 45,
        necessaryMinutes: 0,
        funMinutes: 0,
        wasteMinutes: 15,
        contextMinutes: { study: 45 },
      },
    ];

    const allHeatmap = computeWeekdayHourHeatmap(metrics, [], 'all');
    expect(allHeatmap.cells).toHaveLength(7 * 24);
    expect(allHeatmap.maxProductivityMinutes).toBe(60);
    expect(allHeatmap.peakSlot).toMatchObject({
      weekdayLabel: 'Thu',
      hourLabel: '9:00 AM',
      minutes: 60,
    });

    const studyHeatmap = computeWeekdayHourHeatmap(metrics, [], 'study');
    expect(studyHeatmap.peakSlot?.weekdayLabel).toBe('Fri');
  });

  it('detects recurring routines like "Coding starts around 9:00 AM"', () => {
    const signatures: RoutineSignatureRecord[] = [
      {
        signatureKey: 'coding::9',
        normalizedPhrase: 'coding',
        displayLabel: 'Coding',
        category: 'PRODUCTIVITY',
        contextLabel: 'work',
        hourBucket: 9,
        avgStartMinutesOfDay: 9 * 60,
        avgDurationMinutes: 90,
        occurrences: 5,
        lastSeenDateKey: '2026-12-04',
      },
    ];

    const detected = detectRecurringRoutines(signatures, []);
    expect(detected).toHaveLength(1);
    expect(detected[0]?.statement).toBe('Coding starts around 9:00 AM');
    expect(detected[0]?.occurrences).toBe(5);
  });

  it('compares This Week vs. Last Week accurately', () => {
    const now = new Date(2026, 11, 5, 12, 0, 0, 0).getTime();
    const summaries: DailySummary[] = [
      // This week (total 500 -> 50% P, 30% N, 15% F, 5% W)
      {
        dateKey: '2026-12-04',
        totalLoggedMinutes: 500,
        productivityMinutes: 250,
        necessaryMinutes: 150,
        funMinutes: 75,
        wasteMinutes: 25,
        productivityPct: 50,
        necessaryPct: 30,
        funPct: 15,
        wastePct: 5,
        longestProductiveSessionMinutes: 120,
        idleMinutes: 940,
        calculatedAt: now,
      },
      // Previous week (total 500 -> 25% P, 40% N, 15% F, 20% W)
      {
        dateKey: '2026-11-24',
        totalLoggedMinutes: 500,
        productivityMinutes: 125,
        necessaryMinutes: 200,
        funMinutes: 75,
        wasteMinutes: 100,
        productivityPct: 25,
        necessaryPct: 40,
        funPct: 15,
        wastePct: 20,
        longestProductiveSessionMinutes: 60,
        idleMinutes: 940,
        calculatedAt: now,
      },
    ];

    const cmp = comparePeriods(summaries, 'week', now, 'all');
    expect(cmp.productivityDeltaPct).toBe(25);
    expect(cmp.wasteDeltaPct).toBe(-15);
    expect(cmp.longestSessionDeltaMinutes).toBe(60);
  });

  it('evaluates configurable coaching goals, longest session, and optional contexts', () => {
    const now = new Date(2026, 11, 5, 15, 0, 0, 0).getTime();
    const entries: TimelineEntry[] = [
      {
        id: '1',
        startTimestamp: new Date(2026, 11, 5, 9, 0, 0, 0).getTime(),
        endTimestamp: new Date(2026, 11, 5, 11, 0, 0, 0).getTime(),
        durationMinutes: 120,
        title: 'API coding sprint',
        category: 'PRODUCTIVITY',
        contextLabel: 'work',
        aiReasoning: 'test',
        rolledUpDate: null,
      },
      {
        id: '2',
        startTimestamp: new Date(2026, 11, 5, 11, 4, 0, 0).getTime(),
        endTimestamp: new Date(2026, 11, 5, 12, 4, 0, 0).getTime(),
        durationMinutes: 60,
        title: 'Study architecture',
        category: 'PRODUCTIVITY',
        contextLabel: 'study',
        aiReasoning: 'test',
        rolledUpDate: null,
      },
    ];

    expect(computeLongestProductiveSession(entries)).toBe(184);
    expect(inferContextLabel('Study system design lecture')).toBe('study');
    expect(inferContextLabel('Sleeping 8 hours')).toBe('health');

    const evals = evaluateGoalProgress(DEFAULT_COACHING_GOALS, [], entries, now);
    const deepWork = evals.find((e) => e.goal.id === 'increase_deep_work');
    expect(deepWork?.actualMinutesPerDay).toBe(180);
    expect(deepWork?.attainmentPct).toBe(75);
    expect(deepWork?.status).toBe('on_track');

    const wasteCap = evals.find((e) => e.goal.id === 'cut_time_waste');
    expect(wasteCap?.status).toBe('exceeded');
  });
});
