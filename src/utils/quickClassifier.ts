import { lookupActivityCache, saveActivityCache } from '../db/chronoRepository';
import type { ActivityCategory } from '../types/chrono';

interface ClassificationResult {
  category: ActivityCategory;
  aiReasoning: string;
  fromCache: boolean;
}

const PRODUCTIVITY_KEYWORDS = [
  'code',
  'coding',
  'build',
  'api',
  'debug',
  'fix',
  'refactor',
  'study',
  'read docs',
  'documentation',
  'write',
  'design',
  'figma',
  'meeting',
  'work',
  'deploy',
  'test',
  'research',
  'learn',
  'course',
  'lecture',
  'plan',
  'gym',
  'workout',
  'meditat',
  'deep work',
  'chronopulse',
];

const WASTE_KEYWORDS = [
  'scroll',
  'reels',
  'shorts',
  'tiktok',
  'doomscroll',
  'procrastinat',
  'distract',
  'aimless',
  'twitter',
  'reddit rabbit',
  'time waste',
  'binge feed',
  'idle',
  'youtube shorts',
];

const FUN_KEYWORDS = [
  'movie',
  'film',
  'netflix',
  'anime',
  'game',
  'gaming',
  'music',
  'spotify',
  'dinner',
  'lunch',
  'coffee',
  'walk',
  'friend',
  'family',
  'party',
  'chill',
  'relax',
  'nap',
  'hobby',
  'podcast',
  'youtube',
  'watch',
  'cook',
];

export function classifyByLocalHeuristics(title: string): {
  category: ActivityCategory;
  aiReasoning: string;
} {
  const lower = title.trim().toLowerCase();

  if (WASTE_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      category: 'WASTE',
      aiReasoning: 'Local rule match: passive feed / distraction pattern',
    };
  }

  if (PRODUCTIVITY_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      category: 'PRODUCTIVITY',
      aiReasoning: 'Local rule match: focused creation, learning, or execution',
    };
  }

  if (FUN_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      category: 'FUN',
      aiReasoning: 'Local rule match: intentional leisure, rest, or recreation',
    };
  }

  return {
    category: 'PRODUCTIVITY',
    aiReasoning: 'Default local classification (click pill anytime to override)',
  };
}

/**
 * Checks SHA-256 activityCache in IndexedDB first (< 1ms),
 * then falls back to deterministic local rules (upgraded with Gemini in Phase 4).
 */
export async function classifyActivityFast(title: string): Promise<ClassificationResult> {
  const cached = await lookupActivityCache(title);
  if (cached) {
    return {
      category: cached.category,
      aiReasoning: `${cached.aiReasoning} (SHA-256 cache hit)`,
      fromCache: true,
    };
  }

  const ruleResult = classifyByLocalHeuristics(title);
  await saveActivityCache(title, ruleResult.category, ruleResult.aiReasoning, 'rule');
  return {
    ...ruleResult,
    fromCache: false,
  };
}
