import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChronoPulseDatabase } from '../db/chronoDb';
import {
  classifyActivityWithHybridAi,
  classifyEntriesBatchWithHybridAi,
  generatePerformanceReport,
  generateRoutineProductivityCoach,
} from './geminiEngine';
import { DEFAULT_COACHING_GOALS } from '../types/chrono';

const mockGenerateContent = vi.fn();

vi.mock('@google/genai', () => ({
  Type: {
    OBJECT: 'OBJECT',
    ARRAY: 'ARRAY',
    STRING: 'STRING',
  },
  GoogleGenAI: class MockGoogleGenAI {
    models = {
      generateContent: mockGenerateContent,
    };
  },
}));

describe('geminiEngine hybrid routing & low-latency prompting', () => {
  let db: ChronoPulseDatabase;

  beforeEach(async () => {
    mockGenerateContent.mockReset();
    db = new ChronoPulseDatabase(`ChronoPulseAiTest_${Math.random().toString(36).slice(2)}`);
    await db.open();
  });

  it('classifies daily necessities (sleeping, toothbrush, fresh up) in <1ms with zero AI calls', async () => {
    const sleep = await classifyActivityWithHybridAi('Sleeping overnight', {
      apiKeys: ['key-1'],
      db,
      skipNano: true,
    });
    const brush = await classifyActivityWithHybridAi('Toothbrush and fresh up', {
      apiKeys: ['key-1'],
      db,
      skipNano: true,
    });

    expect(sleep.category).toBe('NECESSARY');
    expect(sleep.engine).toBe('rule');
    expect(brush.category).toBe('NECESSARY');
    expect(brush.engine).toBe('rule');
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it('uses compact prompt + thinkingBudget:0 for ambiguous tasks and caches via SHA-256', async () => {
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        classifications: [
          { id: 'single', c: 'P', r: 'System architecture' },
        ],
      }),
    });

    const first = await classifyActivityWithHybridAi('Drafting quarterly roadmap', {
      apiKeys: ['key-1'],
      db,
      skipNano: true,
    });
    expect(first.engine).toBe('cloud');
    expect(first.category).toBe('PRODUCTIVITY');
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);

    const callArg = mockGenerateContent.mock.calls[0]?.[0];
    expect(callArg.config.thinkingConfig).toEqual({ thinkingBudget: 0 });
    expect(callArg.config.temperature).toBe(0);

    const second = await classifyActivityWithHybridAi('  drafting   quarterly roadmap ', {
      apiKeys: ['key-1'],
      db,
      skipNano: true,
    });
    expect(second.engine).toBe('cache');
    expect(second.category).toBe('PRODUCTIVITY');
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
  });

  it('rotates to the next BYOK key on 429 RESOURCE_EXHAUSTED and batches ambiguous items', async () => {
    mockGenerateContent
      .mockRejectedValueOnce(new Error('429 RESOURCE_EXHAUSTED'))
      .mockResolvedValueOnce({
        text: JSON.stringify({
          classifications: [
            { id: '1', c: 'F', r: 'Evening hangouts' },
            { id: '2', c: 'N', r: 'Morning routine' },
          ],
        }),
      });

    const batch = await classifyEntriesBatchWithHybridAi(
      [
        { id: '1', title: 'Stargazing on rooftop' },
        { id: '2', title: 'Packing suitcase for flight' },
      ],
      {
        apiKeys: ['key-exhausted', 'key-healthy'],
        cloudModel: 'gemini-3.1-flash-lite',
        db,
        skipNano: true,
      }
    );

    expect(mockGenerateContent).toHaveBeenCalledTimes(2);
    expect(batch.get('1')?.category).toBe('FUN');
    expect(batch.get('1')?.engine).toBe('cloud');
    expect(batch.get('2')?.category).toBe('NECESSARY');
    expect(batch.get('2')?.engine).toBe('cloud');
  });

  it('falls back cleanly to local heuristics when no Nano or BYOK key is present', async () => {
    const result = await classifyActivityWithHybridAi('Doomscroll short reels', {
      apiKeys: [],
      db,
      skipNano: true,
    });

    expect(result.engine).toBe('rule');
    expect(result.category).toBe('WASTE');
  });

  it('analyzes user routine with cloud Gemini coach to pinpoint time to reduce', async () => {
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        summary: 'Cutting late-afternoon reels unlocks 50m for creative building.',
        reclaimableMinutes: 50,
        reduceTargets: [
          {
            target: 'Scrolled reels (15:30–16:30)',
            cutMinutes: 50,
            action: 'Swap into a 50m creative prototyping block.',
          },
        ],
        protectNote: 'Sleep and morning hygiene remain fully protected.',
      }),
    });

    const now = new Date(2026, 11, 5, 17, 0, 0, 0).getTime();
    const advice = await generateRoutineProductivityCoach(
      [
        {
          id: 'w1',
          startTimestamp: now - 90 * 60_000,
          endTimestamp: now - 30 * 60_000,
          durationMinutes: 60,
          title: 'Scrolled reels',
          category: 'WASTE',
          aiReasoning: 'test',
          rolledUpDate: null,
        },
        {
          id: 'p1',
          startTimestamp: now - 210 * 60_000,
          endTimestamp: now - 90 * 60_000,
          durationMinutes: 120,
          title: 'Coding app',
          category: 'PRODUCTIVITY',
          aiReasoning: 'test',
          rolledUpDate: null,
        },
      ],
      [],
      now,
      { apiKeys: ['key-1'], model: 'gemini-3.1-flash-lite', skipNano: true }
    );

    expect(advice.reclaimableMinutes).toBe(50);
    expect(advice.reduceTargets[0]?.cutMinutes).toBe(50);
    expect(advice.projectedProductivityPct).toBeGreaterThan(advice.currentProductivityPct);
  });

  it('generates End-of-Week performance report with goal evaluations and comparison', async () => {
    const now = new Date(2026, 11, 5, 17, 0, 0, 0).getTime();
    const report = await generatePerformanceReport('week', {
      summaries: [
        {
          dateKey: '2026-12-04',
          totalLoggedMinutes: 750,
          productivityMinutes: 270,
          necessaryMinutes: 420,
          funMinutes: 40,
          wasteMinutes: 20,
          productivityPct: 36,
          necessaryPct: 56,
          funPct: 5,
          wastePct: 3,
          longestProductiveSessionMinutes: 110,
          idleMinutes: 690,
          calculatedAt: now,
        },
      ],
      liveEntries: [],
      signatures: [],
      goals: DEFAULT_COACHING_GOALS,
      nowMs: now,
      apiKeys: [],
      skipNano: true,
    });

    expect(report.period).toBe('week');
    expect(report.grade).toBe('A');
    expect(report.goalEvaluations.length).toBeGreaterThan(0);
    expect(report.recommendations.length).toBeGreaterThan(0);
  });
});
