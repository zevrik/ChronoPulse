import { GoogleGenAI, Type } from '@google/genai';
import type { ChronoPulseDatabase } from '../db/chronoDb';
import { chronoDb } from '../db/chronoDb';
import { lookupActivityCache, saveActivityCache } from '../db/chronoRepository';
import type {
  ActivityCategory,
  CoachingGoal,
  ContextLabel,
  DailySummary,
  RoutineSignatureRecord,
  TimelineEntry,
} from '../types/chrono';
import {
  comparePeriods,
  detectRecurringRoutines,
  evaluateGoalProgress,
  type GoalEvaluation,
  type PeriodComparison,
} from '../utils/analyticsEngine';
import { classifyByLocalHeuristics } from '../utils/quickClassifier';
import {
  buildLocalRoutineCoaching,
  buildRoutineSnapshot,
  projectProductivityPct,
  type RoutineCoachingAdvice,
} from '../utils/routineAnalyzer';

interface LanguageModelSession {
  prompt: (input: string) => Promise<string>;
  clone?: () => Promise<LanguageModelSession>;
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

// Compact single-letter codes cut output tokens & LLM latency dramatically
const CODE_TO_CATEGORY: Record<string, ActivityCategory> = {
  P: 'PRODUCTIVITY',
  PRODUCTIVITY: 'PRODUCTIVITY',
  N: 'NECESSARY',
  NECESSARY: 'NECESSARY',
  F: 'FUN',
  FUN: 'FUN',
  W: 'WASTE',
  WASTE: 'WASTE',
};

const COMPACT_SYSTEM_PROMPT =
  'Classify activity: P=work/study/code, N=necessary(sleep/toothbrush/fresh/bath/meals/chores), F=fun/leisure, W=waste/doomscroll. JSON only.';

let cachedNanoSessionPromise: Promise<LanguageModelSession | null> | null = null;

function mapCategoryToken(raw: unknown): ActivityCategory | null {
  if (typeof raw !== 'string') return null;
  return CODE_TO_CATEGORY[raw.trim().toUpperCase()] ?? null;
}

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

async function getReusableNanoSession(): Promise<LanguageModelSession | null> {
  if (typeof window === 'undefined') return null;
  const lm = (window as unknown as { LanguageModel?: LanguageModelGlobal }).LanguageModel;
  if (!lm?.availability || !lm?.create) return null;

  if (!cachedNanoSessionPromise) {
    cachedNanoSessionPromise = (async () => {
      try {
        const status = await lm.availability!();
        if (status !== 'available') return null;
        return await lm.create!({ systemPrompt: COMPACT_SYSTEM_PROMPT });
      } catch {
        return null;
      }
    })();
  }

  const baseSession = await cachedNanoSessionPromise;
  if (!baseSession) {
    cachedNanoSessionPromise = null;
    return null;
  }

  if (baseSession.clone) {
    try {
      return await baseSession.clone();
    } catch {
      return baseSession;
    }
  }
  return baseSession;
}

async function classifyWithChromeNano(title: string): Promise<{
  category: ActivityCategory;
  aiReasoning: string;
} | null> {
  try {
    const session = await getReusableNanoSession();
    if (!session) return null;

    const shouldDestroy = session.clone !== undefined;
    try {
      const raw = await session.prompt(`"${title}" -> {"c":"P|N|F|W","r":"2-4 word tag"}`);
      const parsed = extractJsonObject(raw);
      const category = mapCategoryToken(parsed?.c ?? parsed?.category);
      if (!category) return null;

      const reasonRaw = parsed?.r ?? parsed?.reasoning;
      const reasoning =
        typeof reasonRaw === 'string' && reasonRaw.trim()
          ? reasonRaw.trim()
          : 'Chrome Gemini Nano';

      return {
        category,
        aiReasoning: `${reasoning} (Gemini Nano)`,
      };
    } finally {
      if (shouldDestroy) {
        session.destroy?.();
      }
    }
  } catch {
    cachedNanoSessionPromise = null;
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

  // Ultra-compact payload minimizes input & output tokens for lowest latency
  const compactInput =
    items.length === 1
      ? `${COMPACT_SYSTEM_PROMPT}\n"${items[0].title}"`
      : `${COMPACT_SYSTEM_PROMPT}\n${items.map((i) => `${i.id}:${i.title}`).join('\n')}`;

  const isSingle = items.length === 1;

  for (const apiKey of cleanKeys) {
    const ai = new GoogleGenAI({ apiKey });

    for (const model of modelCandidates) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: compactInput,
          config: {
            temperature: 0,
            maxOutputTokens: isSingle ? 36 : Math.min(384, items.length * 28 + 24),
            thinkingConfig: { thinkingBudget: 0 },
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
                      c: {
                        type: Type.STRING,
                        enum: ['P', 'N', 'F', 'W'],
                      },
                      r: { type: Type.STRING },
                    },
                    required: ['id', 'c', 'r'],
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
          const id =
            typeof record.id === 'string' && record.id
              ? record.id
              : isSingle
                ? items[0].id
                : '';
          const category = mapCategoryToken(record.c ?? record.category);
          if (!id || !category) continue;

          const reasonRaw = record.r ?? record.reasoning;
          const reasoning =
            typeof reasonRaw === 'string' && reasonRaw.trim()
              ? reasonRaw.trim()
              : `Classified by ${model}`;

          map.set(id, {
            category,
            aiReasoning: `${reasoning} (${model})`,
          });
        }

        if (map.size > 0) {
          return map;
        }
      } catch (error) {
        if (isQuotaOrRateLimitError(error)) {
          break;
        }
        if (isModelUnavailableError(error)) {
          continue;
        }
        break;
      }
    }
  }

  return null;
}

/**
 * Low-Latency Tiered Hybrid Classifier:
 * 1) SHA-256 IndexedDB cache (< 1ms, 0 tokens)
 * 2) High-confidence local routine fast-path (< 1ms, 0 tokens — sleep, toothbrush, fresh, etc.)
 * 3) Chrome Built-in AI (reusable Gemini Nano session)
 * 4) Google AI Studio BYOK (compact prompt + thinkingBudget: 0 + key rotation)
 * 5) Local heuristic fallback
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

  const fastRule = classifyByLocalHeuristics(title);
  if (fastRule.confident) {
    await saveActivityCache(title, fastRule.category, fastRule.aiReasoning, 'rule', db);
    return {
      category: fastRule.category,
      aiReasoning: fastRule.aiReasoning,
      engine: 'rule',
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

  await saveActivityCache(title, fastRule.category, fastRule.aiReasoning, 'rule', db);
  return {
    category: fastRule.category,
    aiReasoning: fastRule.aiReasoning,
    engine: 'rule',
  };
}

/**
 * Batches multiple unclassified entries into a single compact cloud JSON call
 * during post-12:00 AM midnight rollup, after checking cache, fast rules, and Gemini Nano.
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

    const fastRule = classifyByLocalHeuristics(item.title);
    if (fastRule.confident) {
      await saveActivityCache(item.title, fastRule.category, fastRule.aiReasoning, 'rule', db);
      results.set(item.id, {
        category: fastRule.category,
        aiReasoning: fastRule.aiReasoning,
        engine: 'rule',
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
      results.set(item.id, {
        category: rule.category,
        aiReasoning: rule.aiReasoning,
        engine: 'rule',
      });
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
  const avgNec = Math.round(
    recent.reduce((sum, d) => sum + (d.necessaryPct ?? 0), 0) / recent.length
  );
  const avgFun = Math.round(recent.reduce((sum, d) => sum + d.funPct, 0) / recent.length);
  const avgWaste = Math.max(0, 100 - avgProd - avgNec - avgFun);

  const numericPayload = recent.map((d) => ({
    d: d.dateKey,
    m: d.totalLoggedMinutes,
    P: d.productivityPct,
    N: d.necessaryPct ?? 0,
    F: d.funPct,
    W: d.wastePct,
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
          contents: `Analyze aggregated daily % (P=Productivity, N=Necessary, F=Fun, W=Waste):\n${JSON.stringify(
            numericPayload
          )}`,
          config: {
            temperature: 0.2,
            maxOutputTokens: 160,
            thinkingConfig: { thinkingBudget: 0 },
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
    headline: `${avgProd}% Productive • ${avgNec}% Necessary • ${avgFun}% Fun • ${avgWaste}% Waste`,
    insight: `Across your last ${recent.length} archived ${
      recent.length === 1 ? 'day' : 'days'
    }, you averaged ${avgProd}% focused work, ${avgNec}% daily necessities, and ${avgWaste}% waste.`,
    suggestion:
      avgWaste > 20
        ? 'Consider replacing one recurring drift block with extra sleep or intentional leisure.'
        : 'Healthy daily rhythm—protect your sleep/necessities baseline while sustaining deep work.',
    sourceLabel: 'Local Statistical Insight',
  };
}

/**
 * Analyzes the user's rolling 24h routine (specific tasks, time-of-day windows, unlogged gaps)
 * plus past-day numeric baseline to pinpoint WHICH activities/time blocks to reduce
 * in order to increase Productivity & Creativity—while protecting Daily Necessities.
 */
export async function generateRoutineProductivityCoach(
  entries: TimelineEntry[],
  summaries: DailySummary[],
  nowMs: number = Date.now(),
  options: {
    apiKeys?: string[];
    model?: string;
    skipNano?: boolean;
    goals?: CoachingGoal[];
    signatures?: RoutineSignatureRecord[];
  } = {}
): Promise<RoutineCoachingAdvice> {
  const snapshot = buildRoutineSnapshot(entries, summaries, nowMs);
  const localBaseline = buildLocalRoutineCoaching(snapshot);

  if (snapshot.entryCount === 0 && !snapshot.weeklyAvg) {
    return localBaseline;
  }

  const activeGoals = (options.goals ?? [])
    .filter((g) => g.enabled)
    .map((g) => `${g.title} (${g.direction === 'at_least' ? '>=' : '<='} ${g.targetMinutesPerDay}m/d)`);
  const routines = detectRecurringRoutines(options.signatures ?? [], entries)
    .slice(0, 3)
    .map((r) => r.statement);

  const compactDigest = {
    mins24h: {
      P: snapshot.productivityMinutes,
      N: snapshot.necessaryMinutes,
      F: snapshot.funMinutes,
      W: snapshot.wasteMinutes,
      unlogged: snapshot.unloggedMinutes,
    },
    peakP: snapshot.peakProductivityPeriod,
    waste: snapshot.topWasteBlocks,
    fun: snapshot.topFunBlocks,
    gap: snapshot.largestDaytimeGap,
    avg7d: snapshot.weeklyAvg,
    goals: activeGoals,
    routines,
  };

  const coachPrompt = `Analyze this user's daily routine digest, active coaching goals, and recurring habits. Tell them specifically which time/activities to reduce to achieve their goals & increase Productivity/Creativity (protect Daily Necessities). Digest:\n${JSON.stringify(
    compactDigest
  )}`;

  // 1) Try Chrome Built-in AI (Gemini Nano) if available
  if (!options.skipNano && typeof window !== 'undefined') {
    const lm = (window as unknown as { LanguageModel?: LanguageModelGlobal }).LanguageModel;
    if (lm?.availability && lm?.create) {
      try {
        const status = await lm.availability();
        if (status === 'available') {
          const session = await lm.create({
            systemPrompt:
              'Productivity coach. Output JSON: {"summary":"1 sentence","reclaimableMinutes":number,"reduceTargets":[{"target":"activity & time","cutMinutes":number,"action":"swap action"}],"protectNote":"short note"}',
          });
          try {
            const raw = await session.prompt(coachPrompt);
            const parsed = extractJsonObject(raw);
            if (typeof parsed?.summary === 'string' && Array.isArray(parsed?.reduceTargets)) {
              const reclaimable =
                typeof parsed.reclaimableMinutes === 'number'
                  ? Math.max(0, Math.round(parsed.reclaimableMinutes))
                  : localBaseline.reclaimableMinutes;
              const targets = parsed.reduceTargets
                .filter(
                  (t): t is { target: string; cutMinutes: number; action: string } =>
                    Boolean(t) &&
                    typeof t === 'object' &&
                    typeof (t as Record<string, unknown>).target === 'string' &&
                    typeof (t as Record<string, unknown>).cutMinutes === 'number' &&
                    typeof (t as Record<string, unknown>).action === 'string'
                )
                .slice(0, 3);

              if (targets.length > 0) {
                return {
                  summary: parsed.summary,
                  reclaimableMinutes: reclaimable,
                  currentProductivityPct: snapshot.currentProductivityPct,
                  projectedProductivityPct: projectProductivityPct(snapshot, reclaimable),
                  reduceTargets: targets,
                  protectNote:
                    typeof parsed.protectNote === 'string' && parsed.protectNote.trim()
                      ? parsed.protectNote.trim()
                      : localBaseline.protectNote,
                  sourceLabel: 'Gemini Nano Local',
                };
              }
            }
          } finally {
            session.destroy?.();
          }
        }
      } catch {
        // Fall through to Cloud BYOK or Local Routine Analyzer
      }
    }
  }

  // 2) Try Cloud Gemini (compact low-latency config with key rotation)
  const keys = (options.apiKeys ?? []).map((k) => k.trim()).filter(Boolean);
  const modelCandidates = Array.from(
    new Set([
      options.model?.trim() || 'gemini-3.1-flash-lite',
      'gemini-3.8-flash',
      'gemini-2.5-flash-lite',
    ])
  );

  for (const apiKey of keys) {
    const ai = new GoogleGenAI({ apiKey });
    for (const model of modelCandidates) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: coachPrompt,
          config: {
            temperature: 0.2,
            maxOutputTokens: 240,
            thinkingConfig: { thinkingBudget: 0 },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                reclaimableMinutes: { type: Type.NUMBER },
                reduceTargets: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      target: { type: Type.STRING },
                      cutMinutes: { type: Type.NUMBER },
                      action: { type: Type.STRING },
                    },
                    required: ['target', 'cutMinutes', 'action'],
                  },
                },
                protectNote: { type: Type.STRING },
              },
              required: ['summary', 'reclaimableMinutes', 'reduceTargets', 'protectNote'],
            },
          },
        });

        const parsed = extractJsonObject(response.text ?? '');
        if (typeof parsed?.summary === 'string' && Array.isArray(parsed?.reduceTargets)) {
          const reclaimable =
            typeof parsed.reclaimableMinutes === 'number'
              ? Math.max(0, Math.round(parsed.reclaimableMinutes))
              : localBaseline.reclaimableMinutes;
          const targets = parsed.reduceTargets
            .filter(
              (t): t is { target: string; cutMinutes: number; action: string } =>
                Boolean(t) &&
                typeof t === 'object' &&
                typeof (t as Record<string, unknown>).target === 'string' &&
                typeof (t as Record<string, unknown>).cutMinutes === 'number' &&
                typeof (t as Record<string, unknown>).action === 'string'
            )
            .slice(0, 3);

          return {
            summary: parsed.summary,
            reclaimableMinutes: reclaimable,
            currentProductivityPct: snapshot.currentProductivityPct,
            projectedProductivityPct: projectProductivityPct(snapshot, reclaimable),
            reduceTargets: targets.length > 0 ? targets : localBaseline.reduceTargets,
            protectNote:
              typeof parsed.protectNote === 'string' && parsed.protectNote.trim()
                ? parsed.protectNote.trim()
                : localBaseline.protectNote,
            sourceLabel: model,
          };
        }
      } catch (error) {
        if (isQuotaOrRateLimitError(error)) {
          break;
        }
        if (isModelUnavailableError(error)) {
          continue;
        }
        break;
      }
    }
  }

  return localBaseline;
}

export interface PerformanceReport {
  period: 'week' | 'month';
  headline: string;
  grade: 'A' | 'B' | 'C' | 'D';
  trendSummary: string;
  recommendations: string[];
  goalEvaluations: GoalEvaluation[];
  comparison: PeriodComparison;
  sourceLabel: string;
}

function buildLocalPerformanceReport(
  period: 'week' | 'month',
  comparison: PeriodComparison,
  goalEvaluations: GoalEvaluation[],
  routines: string[]
): PerformanceReport {
  const curr = comparison.current;
  const prev = comparison.previous;
  const prodDelta = comparison.productivityDeltaPct;
  const wasteDelta = comparison.wasteDeltaPct;

  const metGoals = goalEvaluations.filter((g) => g.status !== 'needs_focus').length;
  const goalRatio = goalEvaluations.length > 0 ? metGoals / goalEvaluations.length : 1;

  let grade: PerformanceReport['grade'] = 'B';
  if (curr.daysCount === 0) grade = 'C';
  else if (curr.productivityPct >= 32 && goalRatio >= 0.66 && curr.wastePct <= 12) grade = 'A';
  else if (curr.productivityPct >= 22 && curr.wastePct <= 20) grade = 'B';
  else if (curr.productivityPct >= 14) grade = 'C';
  else grade = 'D';

  const periodName = period === 'week' ? 'Weekly' : 'Monthly';
  const headline =
    curr.daysCount === 0
      ? `No ${period}ly data archived yet`
      : `${periodName} Grade ${grade} • ${curr.productivityPct}% Productivity (${curr.avgProductivityMinutes}m/day avg)`;

  const trendParts: string[] = [];
  if (prev.daysCount > 0) {
    trendParts.push(
      `Productivity shifted ${prodDelta >= 0 ? `+${prodDelta}%` : `${prodDelta}%`} vs. previous ${period} (${prev.productivityPct}% → ${curr.productivityPct}%).`
    );
    trendParts.push(
      `Time Waste changed by ${wasteDelta >= 0 ? `+${wasteDelta}%` : `${wasteDelta}%`} and longest productive sessions averaged ${curr.avgLongestSessionMinutes}m.`
    );
  } else if (curr.daysCount > 0) {
    trendParts.push(
      `Across ${curr.daysCount} archived days, longest productive blocks averaged ${curr.avgLongestSessionMinutes}m with ${curr.avgIdleMinutes}m unlogged/idle per day.`
    );
  } else {
    trendParts.push(
      `Log activities across multiple days (or load Demo Data) to unlock ${period}ly trend comparisons.`
    );
  }

  const recommendations: string[] = [];
  for (const g of goalEvaluations) {
    if (g.status === 'needs_focus') {
      const gap = Math.abs(g.actualMinutesPerDay - g.goal.targetMinutesPerDay);
      recommendations.push(
        `${g.goal.title}: currently ${g.actualMinutesPerDay}m/day vs. target ${g.goal.targetMinutesPerDay}m/day — shift ~${gap}m/day from ${curr.avgWasteMinutes > 15 ? 'Time Waste' : 'unlogged drift'}.`
      );
    }
  }
  if (routines.length > 0) {
    recommendations.push(`Anchor deep work around detected pattern: "${routines[0]}".`);
  }
  if (recommendations.length === 0) {
    recommendations.push(
      'All active coaching goals are on track—maintain your nightly Daily Necessities baseline to sustain focus.'
    );
  }

  return {
    period,
    headline,
    grade,
    trendSummary: trendParts.join(' '),
    recommendations: recommendations.slice(0, 3),
    goalEvaluations,
    comparison,
    sourceLabel: 'Local Trend Engine',
  };
}

/**
 * Generates an End-of-Week (7d) or End-of-Month (30d) personalized AI Performance Report
 * combining configured coaching goals, period-over-period trends, and recurring routines.
 */
export async function generatePerformanceReport(
  period: 'week' | 'month',
  params: {
    summaries: DailySummary[];
    liveEntries: TimelineEntry[];
    signatures: RoutineSignatureRecord[];
    goals: CoachingGoal[];
    nowMs?: number;
    contextFilter?: ContextLabel | 'all';
    apiKeys?: string[];
    trendModel?: string;
    skipNano?: boolean;
  }
): Promise<PerformanceReport> {
  const nowMs = params.nowMs ?? Date.now();
  const comparison = comparePeriods(
    params.summaries,
    period,
    nowMs,
    params.contextFilter ?? 'all'
  );
  const goalEvaluations = evaluateGoalProgress(
    params.goals,
    params.summaries,
    params.liveEntries,
    nowMs
  );
  const routines = detectRecurringRoutines(
    params.signatures,
    params.liveEntries,
    params.contextFilter ?? 'all'
  )
    .slice(0, 4)
    .map((r) => r.statement);

  const fallback = buildLocalPerformanceReport(period, comparison, goalEvaluations, routines);
  if (comparison.current.daysCount === 0) {
    return fallback;
  }

  const compactDigest = {
    period,
    current: comparison.current,
    previous: comparison.previous,
    deltas: {
      prodPct: comparison.productivityDeltaPct,
      wastePct: comparison.wasteDeltaPct,
      longestSessionMins: comparison.longestSessionDeltaMinutes,
      idleMins: comparison.idleDeltaMinutes,
    },
    goals: goalEvaluations.map((g) => ({
      title: g.goal.title,
      actual: g.actualMinutesPerDay,
      target: g.goal.targetMinutesPerDay,
      status: g.status,
    })),
    routines,
  };

  const keys = (params.apiKeys ?? []).map((k) => k.trim()).filter(Boolean);
  const modelCandidates = Array.from(
    new Set([params.trendModel?.trim() || 'gemini-3.8-flash', 'gemini-2.5-flash'])
  );

  for (const apiKey of keys) {
    const ai = new GoogleGenAI({ apiKey });
    for (const model of modelCandidates) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: `Create a concise End-of-${period === 'week' ? 'Week' : 'Month'} performance report with trend-based coaching recommendations from this numeric summary:\n${JSON.stringify(
            compactDigest
          )}`,
          config: {
            temperature: 0.2,
            maxOutputTokens: 260,
            thinkingConfig: { thinkingBudget: 0 },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                headline: { type: Type.STRING },
                grade: { type: Type.STRING, enum: ['A', 'B', 'C', 'D'] },
                trendSummary: { type: Type.STRING },
                recommendations: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['headline', 'grade', 'trendSummary', 'recommendations'],
            },
          },
        });

        const parsed = extractJsonObject(response.text ?? '');
        const gradeRaw = typeof parsed?.grade === 'string' ? parsed.grade.toUpperCase() : '';
        const grade: PerformanceReport['grade'] =
          gradeRaw === 'A' || gradeRaw === 'B' || gradeRaw === 'C' || gradeRaw === 'D'
            ? gradeRaw
            : fallback.grade;

        if (
          typeof parsed?.headline === 'string' &&
          typeof parsed?.trendSummary === 'string' &&
          Array.isArray(parsed?.recommendations)
        ) {
          const recs = parsed.recommendations
            .filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
            .slice(0, 3);
          return {
            period,
            headline: parsed.headline,
            grade,
            trendSummary: parsed.trendSummary,
            recommendations: recs.length > 0 ? recs : fallback.recommendations,
            goalEvaluations,
            comparison,
            sourceLabel: model,
          };
        }
      } catch (error) {
        if (isQuotaOrRateLimitError(error)) break;
        if (isModelUnavailableError(error)) continue;
        break;
      }
    }
  }

  return fallback;
}
