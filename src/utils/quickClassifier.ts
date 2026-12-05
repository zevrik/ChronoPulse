import { lookupActivityCache, saveActivityCache } from '../db/chronoRepository';
import type { ActivityCategory } from '../types/chrono';

interface ClassificationResult {
  category: ActivityCategory;
  aiReasoning: string;
  fromCache: boolean;
}

const NECESSARY_KEYWORDS = [
  'sleep',
  'sleeping',
  'slept',
  'nap',
  'bedtime',
  'toothbrush',
  'brush teeth',
  'brushing',
  'fresh',
  'freshen',
  'shower',
  'bath',
  'bathing',
  'washroom',
  'toilet',
  'hygiene',
  'skincare',
  'shave',
  'groom',
  'breakfast',
  'lunch',
  'dinner',
  'eat',
  'eating',
  'meal',
  'cook',
  'tea',
  'coffee',
  'commute',
  'grocer',
  'laundry',
  'dishes',
  'clean',
  'chore',
  'errand',
  'medicine',
  'doctor',
  'get ready',
];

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
  'walk',
  'friend',
  'family',
  'party',
  'chill',
  'relax',
  'hobby',
  'podcast',
  'youtube',
  'watch',
];

export function classifyByLocalHeuristics(title: string): {
  category: ActivityCategory;
  aiReasoning: string;
  confident: boolean;
} {
  const lower = title.trim().toLowerCase();

  if (WASTE_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      category: 'WASTE',
      aiReasoning: 'Instant rule: passive feed / distraction',
      confident: true,
    };
  }

  if (NECESSARY_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      category: 'NECESSARY',
      aiReasoning: 'Instant rule: daily life necessity',
      confident: true,
    };
  }

  if (PRODUCTIVITY_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      category: 'PRODUCTIVITY',
      aiReasoning: 'Instant rule: focused work or learning',
      confident: true,
    };
  }

  if (FUN_KEYWORDS.some((kw) => lower.includes(kw))) {
    return {
      category: 'FUN',
      aiReasoning: 'Instant rule: intentional leisure',
      confident: true,
    };
  }

  return {
    category: 'PRODUCTIVITY',
    aiReasoning: 'Default local classification',
    confident: false,
  };
}

/**
 * Checks SHA-256 activityCache in IndexedDB first (< 1ms),
 * then falls back to deterministic local rules.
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
    category: ruleResult.category,
    aiReasoning: ruleResult.aiReasoning,
    fromCache: false,
  };
}
