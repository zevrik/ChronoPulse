import { describe, expect, it } from 'vitest';
import {
  build24hProportionStrip,
  buildDailySummaryFromCategoryMinutes,
  calculateExactPercentages,
  calculateFull24hWindowPercentages,
  computeLive24hTotals,
  ROLLING_WINDOW_MS,
  splitIntervalByCalendarDay,
} from './timeBoundary';
import type { TimelineEntry } from '../types/chrono';

describe('timeBoundary utilities', () => {
  it('splits cross-midnight intervals accurately across calendar days', () => {
    // Dec 4, 2026 23:00 -> Dec 5, 2026 02:00 (local time)
    const start = new Date(2026, 11, 4, 23, 0, 0, 0).getTime();
    const end = new Date(2026, 11, 5, 2, 0, 0, 0).getTime();

    const slices = splitIntervalByCalendarDay(start, end);
    expect(slices).toHaveLength(2);
    expect(slices[0]).toMatchObject({ dateKey: '2026-12-04', minutes: 60 });
    expect(slices[1]).toMatchObject({ dateKey: '2026-12-05', minutes: 120 });
  });

  it('guarantees non-empty category percentages always sum strictly to 100% across all 4 categories', () => {
    const equal = calculateExactPercentages(1, 1, 1, 1);
    expect(
      equal.productivityPct + equal.necessaryPct + equal.funPct + equal.wastePct
    ).toBe(100);

    const uneven = calculateExactPercentages(137, 89, 41, 463);
    expect(
      uneven.productivityPct + uneven.necessaryPct + uneven.funPct + uneven.wastePct
    ).toBe(100);

    expect(calculateExactPercentages(0, 0, 0, 0)).toEqual({
      productivityPct: 0,
      necessaryPct: 0,
      funPct: 0,
      wastePct: 0,
    });
  });

  it('clips live 24h totals strictly to [Now - 24h, Now]', () => {
    const now = new Date(2026, 11, 5, 15, 0, 0, 0).getTime();
    const windowStart = now - ROLLING_WINDOW_MS;

    // Entry spanning 2 hours across the 24h cutoff (1h before cutoff, 1h inside window)
    const straddlingEntry: TimelineEntry = {
      id: 'straddle',
      startTimestamp: windowStart - 60 * 60_000,
      endTimestamp: windowStart + 60 * 60_000,
      durationMinutes: 120,
      title: 'Morning planning',
      category: 'PRODUCTIVITY',
      aiReasoning: 'test',
      rolledUpDate: null,
    };

    const breakdown = computeLive24hTotals([straddlingEntry], now);
    expect(breakdown.productivityMinutes).toBe(60);
    expect(breakdown.totalLoggedMinutes).toBe(60);
    expect(breakdown.unloggedMinutes).toBe(1380);
    expect(breakdown.productivityPct).toBe(100);
  });

  it('builds a DailySummary with zero task text and exact 100% sum', () => {
    const summary = buildDailySummaryFromCategoryMinutes(
      '2026-12-04',
      { PRODUCTIVITY: 435, FUN: 200, WASTE: 110 },
      123456
    );
    expect(summary.totalLoggedMinutes).toBe(745);
    expect(summary.productivityPct + summary.funPct + summary.wastePct).toBe(100);
    expect(summary.calculatedAt).toBe(123456);
  });

  it('computes 5-bucket full 24h percentages summing to 100% and builds proportion strip', () => {
    const full = calculateFull24hWindowPercentages(301, 121, 59, 479, 480);
    expect(
      full.productivityPct +
        full.necessaryPct +
        full.funPct +
        full.wastePct +
        full.unloggedPct
    ).toBe(100);

    const now = new Date(2026, 11, 5, 10, 0, 0, 0).getTime();
    const strip = build24hProportionStrip(
      [
        {
          id: 's1',
          startTimestamp: now - 120 * 60_000,
          endTimestamp: now - 60 * 60_000,
          durationMinutes: 60,
          title: 'Build charts',
          category: 'PRODUCTIVITY',
          aiReasoning: 'test',
          rolledUpDate: null,
        },
      ],
      now
    );

    const totalWidth = strip.segments.reduce((sum, seg) => sum + seg.widthPct, 0);
    expect(totalWidth).toBeCloseTo(100, 4);
    expect(strip.midnightOffsetPct).not.toBeNull();
  });
});
