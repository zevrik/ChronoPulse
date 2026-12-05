import { GoogleGenAI, Type } from '@google/genai';
import type { ChronoPulseDatabase } from '../db/chronoDb';
import { chronoDb } from '../db/chronoDb';
import { lookupActivityCache, saveActivityCache } from '../db/chronoRepository';
import type { ActivityCategory, DailySummary } from '../types/chrono';
import { classifyByLocalHeuristics } from '../utils/quickClassifier';

interface LanguageModelSession {
  prompt: (input: string) => Promise<string>;
  destroy?: () => void;
}

interface LanguageModelGlobal {
  availability?: () => Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>;
  create?: (options?: {
    systemPrompt?: string;
    initialPrompts?: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  }) => Promise<LanguageModelSession>;
}

export interface HybridAiOptions {
  apiKeys?: string[];
  cloudModel?: string;
  db?: ChronoPulseDatabase;
  skipNano?: boolean;
}

export interface AiClassificationResult {
  category: ActivityCategory;
  aiReasoning: string;
  engine: 'cache' | 'nano' | 'cloud' | 'rule';
}

const VALID_CATEGORIES = new Set<ActivityCategory>(['PRODUCTIVITY', 'FUN', 'WASTE']);

const SYSTEM_PROMPT = `You are ChronoPulse's behavioral telemetry classifier.
Classify each user activity into exactly one category:
- PRODUCTIVITY: deep work, coding, building, studying, writing, planning, exercise, career/learning tasks.
- FUN: intentional leisure, movies, gaming, music, socializing, meals, walks, rest.
- WASTE: passive doomscrolling, reels/shorts, aimless distraction, procrastination.
Respond concisely with JSON only.`;

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    const parsed = JSON.parse(candidate);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        const sliced = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
        return sliced && typeof sliced === 'object' ? (sliced as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function isQuotaOrRateLimitError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.toLowerCase().includes('quota') ||
    msg.toLowerCase().includes('rate limit')
  );
}

function isModelUnavailableError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return msg.includes('404') || msg.toLowerCase().includes('not found');
}

async function classifyWithChromeNano(title: string): Promise<{
  category: ActivityCategory;
  aiReasoning: string;
} | null> {
  if (typeof window === 'undefined') return null;
  const lm = (window as unknown as { LanguageModel?: LanguageModelGlobal }).LanguageModel;
  if (!lm?.availability || !lm?.create) return null;

  try {
    const status = await lm.availability();
    if (status !== 'available') return null;

    const session = await lm.create({
      systemPrompt: SYSTEM_PROMPT,
    });
    try {
      const prompt = `Classify this activity: "${title}". Return JSON: {"category":"PRODUCTIVITY|FUN|WASTE","reasoning":"short 1-sentence reason"}`;
      const raw = await session.prompt(prompt);
      const parsed = extractJsonObject(raw);
      const cat = typeof parsed?.category === 'string' ? parsed.category.toUpperCase() : '';
      if (!VALID_CATEGORIES.has(cat as ActivityCategory)) {
        return null;
      }
      const reasoning =
        typeof parsed?.reasoning === 'string' && parsed.reasoning.trim()
          ? parsed.reasoning.trim()
          : 'Classified locally by Chrome Gemini Nano';

      return {
        category: cat as ActivityCategory,
        aiReasoning: `${reasoning} (Gemini Nano)`,
      };
    } finally {
      session.destroy?.();
    }
  } catch {
    return null;
  }
}

async function callGeminiBatchWithKeyRotation(
  items: Array<{ id: string; title: string }>,
  apiKeys: string[],
  primaryModel: string
): Promise<Map<string, { category: ActivityCategory; aiReasoning: string }> | null> {
  const cleanKeys = apiKeys.map((k) => k.trim()).filter(Boolean);
  if (cleanKeys.length === 0 || items.length === 0) return null;

  const modelCandidates = Array.from(
    new Set([primaryModel.trim() || 'gemini-3.1-flash-lite', 'gemini-2.5-flash-lite'])
  );

  for (const apiKey of cleanKeys) {
    const ai = new GoogleGenAI({ apiKey });

    for (const model of modelCandidates) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `${SYSTEM_PROMPT}\n\nClassify each activity below:\n${JSON.stringify(
                    items.map((item) => ({ id: item.id, title: item.title }))
                  )}`,
                },
              ],
            },
          ],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                classifications: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      category: {
                        type: Type.STRING,
                        enum: ['PRODUCTIVITY', 'FUN', 'WASTE'],
                      },
                      reasoning: { type: Type.STRING },
                    },
                    required: ['id', 'category', 'reasoning'],
                  },
                },
              },
              required: ['classifications'],
            },
          },
        });

        const rawText = response.text ?? '';
        const parsed = extractJsonObject(rawText);
        const list = Array.isArray(parsed?.classifications) ? parsed.classifications : null;
        if (!list) continue;

        const map = new Map<string, { category: ActivityCategory; aiReasoning: string }>();
        for (const row of list) {
          if (!row || typeof row !== 'object') continue;
          const record = row as Record<string, unknown>;
          const id = typeof record.id === 'string' ? record.id : '';
          const cat =
            typeof record.category === 'string' ? record.category.toUpperCase() : '';
          if (!id || !VALID_CATEGORIES.has(cat as ActivityCategory)) continue;

          const reasoning =
            typeof record.reasoning === 'string' && record.reasoning.trim()
              ? record.reasoning.trim()
              : `Classified by ${model}`;
          map.set(id, {
            category: cat as ActivityCategory,
            aiReasoning: `${reasoning} (${model})`,
          });
        }

        if (map.size > 0) {
          return map;
        }
      } catch (error) {
        if (isQuotaOrRateLimitError(error)) {
          // Rotate to next BYOK key immediately on 429 / RESOURCE_EXHAUSTED
          break;
        }
        if (isModelUnavailableError(error)) {
          // Try next model candidate with the same key
          continue;
        }
        // Other transient/network error: rotate to next key
        break;
      }
    }
  }

  return null;
}

/**
 * Tiered Hybrid Classifier:
 * 1) SHA-256 IndexedDB cache (< 1ms, 0 tokens)
 * 2) Chrome Built-in AI (window.LanguageModel / Gemini Nano)
 * 3) Google AI Studio BYOK (gemini-3.1-flash-lite) with multi-key 429 rotation
 * 4) Deterministic local heuristic rules fallback
 */
export async function classifyActivityWithHybridAi(
  title: string,
  options: HybridAiOptions = {}
): Promise<AiClassificationResult> {
  const db = options.db ?? chronoDb;

  const cached = await lookupActivityCache(title, db);
  if (cached) {
    return {
      category: cached.category,
      aiReasoning: `${cached.aiReasoning} (SHA-256 cache)`,
      engine: 'cache',
    };
  }

  if (!options.skipNano) {
    const nano = await classifyWithChromeNano(title);
    if (nano) {
      await saveActivityCache(title, nano.category, nano.aiReasoning, 'nano', db);
      return {
        ...nano,
        engine: 'nano',
      };
    }
  }

  const keys = options.apiKeys ?? [];
  if (keys.length > 0) {
    const batchMap = await callGeminiBatchWithKeyRotation(
      [{ id: 'single', title }],
      keys,
      options.cloudModel ?? 'gemini-3.1-flash-lite'
    );
    const cloud = batchMap?.get('single');
    if (cloud) {
      await saveActivityCache(title, cloud.category, cloud.aiReasoning, 'cloud', db);
      return {
        ...cloud,
        engine: 'cloud',
      };
    }
  }

  const rule = classifyByLocalHeuristics(title);
  await saveActivityCache(title, rule.category, rule.aiReasoning, 'rule', db);
  return {
    ...rule,
    engine: 'rule',
  };
}

/**
 * Batches multiple unclassified entries into a single cloud JSON call (1 API call/day)
 * during post-12:00 AM midnight rollup, after checking cache and local Gemini Nano.
 */
export async function classifyEntriesBatchWithHybridAi(
  items: Array<{ id: string; title: string }>,
  options: HybridAiOptions = {}
): Promise<Map<string, AiClassificationResult>> {
  const db = options.db ?? chronoDb;
  const results = new Map<string, AiClassificationResult>();
  const remainingForCloud: Array<{ id: string; title: string }> = [];

  for (const item of items) {
    const cached = await lookupActivityCache(item.title, db);
    if (cached && cached.source !== 'rule') {
      results.set(item.id, {
        category: cached.category,
        aiReasoning: `${cached.aiReasoning} (SHA-256 cache)`,
        engine: 'cache',
      });
      continue;
    }

    if (!options.skipNano) {
      const nano = await classifyWithChromeNano(item.title);
      if (nano) {
        await saveActivityCache(item.title, nano.category, nano.aiReasoning, 'nano', db);
        results.set(item.id, { ...nano, engine: 'nano' });
        continue;
      }
    }

    remainingForCloud.push(item);
  }

  if (remainingForCloud.length > 0 && (options.apiKeys?.length ?? 0) > 0) {
    const cloudMap = await callGeminiBatchWithKeyRotation(
      remainingForCloud,
      options.apiKeys ?? [],
      options.cloudModel ?? 'gemini-3.1-flash-lite'
    );

    if (cloudMap) {
      for (const item of remainingForCloud) {
        const hit = cloudMap.get(item.id);
        if (hit) {
          await saveActivityCache(item.title, hit.category, hit.aiReasoning, 'cloud', db);
          results.set(item.id, { ...hit, engine: 'cloud' });
        }
      }
    }
  }

  for (const item of items) {
    if (!results.has(item.id)) {
      const rule = classifyByLocalHeuristics(item.title);
      await saveActivityCache(item.title, rule.category, rule.aiReasoning, 'rule', db);
      results.set(item.id, { ...rule, engine: 'rule' });
    }
  }

  return results;
}

export interface WeeklyTrendInsight {
  headline: string;
  insight: string;
  suggestion: string;
  sourceLabel: string;
}

/**
 * Tier 3 Weekly Trend AI (gemini-3.8-flash):
 * Generates behavioral balance insights strictly from aggregated dailySummaries
 * percentages & durations—never receiving raw past task titles.
 */
export async function generateWeeklyBalanceInsight(
  summaries: DailySummary[],
  options: { apiKeys?: string[]; trendModel?: string } = {}
): Promise<WeeklyTrendInsight> {
  if (summaries.length === 0) {
    return {
      headline: 'No archived days yet',
      insight: 'Complete at least one calendar day past midnight to unlock multi-day trend insights.',
      suggestion: 'Keep logging on the Live 24h Pulse rail.',
      sourceLabel: 'Local Summary',
    };
  }

  const recent = summaries.slice(0, 14);
  const avgProd = Math.round(
    recent.reduce((sum, d) => sum + d.productivityPct, 0) / recent.length
  );
  const avgFun = Math.round(recent.reduce((sum, d) => sum + d.funPct, 0) / recent.length);
  const avgWaste = Math.max(0, 100 - avgProd - avgFun);

  const numericPayload = recent.map((d) => ({
    date: d.dateKey,
    totalMinutes: d.totalLoggedMinutes,
    productivityPct: d.productivityPct,
    funPct: d.funPct,
    wastePct: d.wastePct,
  }));

  const keys = (options.apiKeys ?? []).map((k) => k.trim()).filter(Boolean);
  const modelCandidates = Array.from(
    new Set([options.trendModel?.trim() || 'gemini-3.8-flash', 'gemini-2.5-flash'])
  );

  for (const apiKey of keys) {
    const ai = new GoogleGenAI({ apiKey });
    for (const model of modelCandidates) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Analyze these aggregated daily time percentages (no task details exist) and provide a concise behavioral balance insight:\n${JSON.stringify(
                    numericPayload
                  )}`,
                },
              ],
            },
          ],
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                headline: { type: Type.STRING },
                insight: { type: Type.STRING },
                suggestion: { type: Type.STRING },
              },
              required: ['headline', 'insight', 'suggestion'],
            },
          },
        });

        const parsed = extractJsonObject(response.text ?? '');
        if (
          typeof parsed?.headline === 'string' &&
          typeof parsed?.insight === 'string' &&
          typeof parsed?.suggestion === 'string'
        ) {
          return {
            headline: parsed.headline,
            insight: parsed.insight,
            suggestion: parsed.suggestion,
            sourceLabel: model,
          };
        }
      } catch (error) {
        if (isModelUnavailableError(error)) continue;
        break;
      }
    }
  }

  return {
    headline: `${avgProd}% Productivity • ${avgFun}% Fun • ${avgWaste}% Waste`,
    insight: `Across your last ${recent.length} archived ${
      recent.length === 1 ? 'day' : 'days'
    }, you averaged ${avgProd}% focused productivity and ${avgWaste}% time waste.`,
    suggestion:
      avgWaste > 20
        ? 'Consider replacing one recurring late-night drift block with intentional rest or leisure.'
        : 'Strong balance—keep protecting your deep-work blocks while preserving intentional leisure.',
    sourceLabel: 'Local Statistical Insight',
  };
}
