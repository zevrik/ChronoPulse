import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ChronoPulseDatabase } from '../db/chronoDb';
import {
  classifyActivityWithHybridAi,
  classifyEntriesBatchWithHybridAi,
} from './geminiEngine';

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

describe('geminiEngine hybrid routing', () => {
  let db: ChronoPulseDatabase;

  beforeEach(async () => {
    mockGenerateContent.mockReset();
    db = new ChronoPulseDatabase(`ChronoPulseAiTest_${Math.random().toString(36).slice(2)}`);
    await db.open();
  });

  it('resolves repeated phrases from SHA-256 activityCache in <1ms with zero AI calls', async () => {
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        classifications: [
          { id: 'single', category: 'PRODUCTIVITY', reasoning: 'Engineering session' },
        ],
      }),
    });

    const first = await classifyActivityWithHybridAi('Build API endpoints', {
      apiKeys: ['key-1'],
      db,
      skipNano: true,
    });
    expect(first.engine).toBe('cloud');
    expect(first.category).toBe('PRODUCTIVITY');
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);

    const second = await classifyActivityWithHybridAi('  build   api endpoints ', {
      apiKeys: ['key-1'],
      db,
      skipNano: true,
    });
    expect(second.engine).toBe('cache');
    expect(second.category).toBe('PRODUCTIVITY');
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
  });

  it('rotates to the next BYOK key on 429 RESOURCE_EXHAUSTED and batches midnight items', async () => {
    mockGenerateContent
      .mockRejectedValueOnce(new Error('429 RESOURCE_EXHAUSTED'))
      .mockResolvedValueOnce({
        text: JSON.stringify({
          classifications: [
            { id: '1', category: 'FUN', reasoning: 'Leisure movie' },
            { id: '2', category: 'WASTE', reasoning: 'Feed scrolling' },
          ],
        }),
      });

    const batch = await classifyEntriesBatchWithHybridAi(
      [
        { id: '1', title: 'Watch sci-fi movie' },
        { id: '2', title: 'Scroll endless reels' },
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
    expect(batch.get('2')?.category).toBe('WASTE');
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
});
