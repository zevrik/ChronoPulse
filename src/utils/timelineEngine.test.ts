import { describe, expect, it } from 'vitest';
import type { TimelineEntry } from '../types/chrono';
import { ROLLING_WINDOW_MS } from './timeBoundary';
import {
  buildContinuousTimelineItems,
  findOverlappingEntries,
  parseTimeRangeExpression,
  resolveComposerTimestamps,
} from './timelineEngine';

describe('timelineEngine', () => {
  it('parses 12-hour, 24-hour, and cross-midnight natural time ranges', () => {
    expect(parseTimeRangeExpression('2:00 PM - 3:30 PM')).toEqual({
      startMinutes: 14 * 60,
      endMinutes: 15 * 60 + 30,
      crossesMidnight: false,
    });

    expect(parseTimeRangeExpression('11:30pm to 1:15am')).toEqual({
      startMinutes: 23 * 60 + 30,
      endMinutes: 1 * 60 + 15,
      crossesMidnight: true,
    });

    expect(parseTimeRangeExpression('invalid text')).toBeNull();
  });

  it('resolves cross-midnight composer timestamps onto the next calendar day', () => {
    const resolved = resolveComposerTimestamps('2026-12-04', '23:30', '01:15');
    expect(resolved).not.toBeNull();
    expect(resolved!.crossesMidnight).toBe(true);
    expect(resolved!.endTimestamp - resolved!.startTimestamp).toBe(105 * 60_000);
  });

  it('detects overlapping timeline entries accurately', () => {
    const base = new Date(2026, 11, 5, 10, 0, 0, 0).getTime();
    const existing: TimelineEntry[] = [
      {
        id: 'e1',
        startTimestamp: base,
        endTimestamp: base + 60 * 60_000,
        durationMinutes: 60,
        title: 'Deep work',
        category: 'PRODUCTIVITY',
        aiReasoning: 'test',
        rolledUpDate: null,
      },
    ];

    expect(findOverlappingEntries(base + 30 * 60_000, base + 90 * 60_000, existing)).toHaveLength(1);
    expect(findOverlappingEntries(base + 60 * 60_000, base + 90 * 60_000, existing)).toHaveLength(0);
  });

  it('interleaves unlogged gaps and 12:00 AM midnight divider in continuous 24h order', () => {
    const now = new Date(2026, 11, 5, 10, 0, 0, 0).getTime();
    const entries: TimelineEntry[] = [
      {
        id: 'yesterday-late',
        startTimestamp: new Date(2026, 11, 4, 22, 0, 0, 0).getTime(),
        endTimestamp: new Date(2026, 11, 4, 23, 0, 0, 0).getTime(),
        durationMinutes: 60,
        title: 'Evening reading',
        category: 'FUN',
        aiReasoning: 'test',
        rolledUpDate: null,
      },
      {
        id: 'today-morning',
        startTimestamp: new Date(2026, 11, 5, 8, 0, 0, 0).getTime(),
        endTimestamp: new Date(2026, 11, 5, 9, 30, 0, 0).getTime(),
        durationMinutes: 90,
        title: 'Code ChronoPulse',
        category: 'PRODUCTIVITY',
        aiReasoning: 'test',
        rolledUpDate: null,
      },
    ];

    const items = buildContinuousTimelineItems(entries, now, 15);

    const midnightItems = items.filter((item) => item.type === 'midnight');
    expect(midnightItems).toHaveLength(1);

    const gapItems = items.filter((item) => item.type === 'gap');
    expect(gapItems.length).toBeGreaterThanOrEqual(2);

    // First item near Live Edge (Now) should be the trailing 30m gap (9:30 -> 10:00)
    expect(items[0]).toMatchObject({ type: 'gap', durationMinutes: 30 });
    // Last item near Now - 24h should be inside the rolling window
    const windowStart = now - ROLLING_WINDOW_MS;
    const last = items[items.length - 1];
    const lastAnchor = last.type === 'gap' ? last.startTimestamp : 0;
    expect(lastAnchor).toBe(windowStart);
  });
});
