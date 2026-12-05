import type { AiEngineTier } from '../types/chrono';

interface LanguageModelApi {
  availability?: () => Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>;
}

declare global {
  interface Window {
    LanguageModel?: LanguageModelApi;
  }
}

export interface AiEngineStatus {
  tier: AiEngineTier;
  badgeLabel: string;
  detailText: string;
  isLocalReady: boolean;
}

export async function detectAiEngineStatus(hasCloudKey: boolean): Promise<AiEngineStatus> {
  if (typeof window !== 'undefined' && window.LanguageModel?.availability) {
    try {
      const availability = await window.LanguageModel.availability();
      if (availability === 'available') {
        return {
          tier: 'nano-local',
          badgeLabel: 'Gemini Nano Local',
          detailText: 'Chrome Built-in AI active • 100% offline & unlimited',
          isLocalReady: true,
        };
      }
      if (availability === 'downloadable' || availability === 'downloading') {
        return {
          tier: hasCloudKey ? 'cloud-flash-lite' : 'demo-mode',
          badgeLabel: hasCloudKey ? 'Gemini 3.1 Flash-Lite' : 'Nano Preparing • Demo',
          detailText:
            availability === 'downloading'
              ? 'Chrome Gemini Nano weights are downloading on-device'
              : 'Chrome Gemini Nano is downloadable in chrome://on-device-internals',
          isLocalReady: false,
        };
      }
    } catch {
      // Fall through to cloud or demo status when Chrome Prompt API is disabled.
    }
  }

  if (hasCloudKey) {
    return {
      tier: 'cloud-flash-lite',
      badgeLabel: 'Gemini 3.1 Flash-Lite',
      detailText: 'Google AI Studio BYOK active • Batched midnight rollup ready',
      isLocalReady: false,
    };
  }

  return {
    tier: 'demo-mode',
    badgeLabel: 'Demo Mode • Local Rules',
    detailText: 'Instant keyword + SHA-256 local classifier (add BYOK key or enable Chrome Nano)',
    isLocalReady: false,
  };
}
