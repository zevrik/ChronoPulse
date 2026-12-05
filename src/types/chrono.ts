export type ActivityCategory = 'PRODUCTIVITY' | 'NECESSARY' | 'FUN' | 'WASTE';

export type ActiveTab = 'live' | 'archive';

export type ThemeMode = 'dark' | 'light';

export type AiEngineTier = 'nano-local' | 'cloud-flash-lite' | 'demo-mode';

export interface CategoryMeta {
  id: ActivityCategory;
  label: string;
  shortLabel: string;
  hex: string;
  description: string;
}

export const CATEGORY_META: Record<ActivityCategory, CategoryMeta> = {
  PRODUCTIVITY: {
    id: 'PRODUCTIVITY',
    label: 'Productivity & Creativity',
    shortLabel: 'Productivity',
    hex: '#10B981',
    description: 'Deep work, building, studying, creative flow',
  },
  NECESSARY: {
    id: 'NECESSARY',
    label: 'Daily Necessities',
    shortLabel: 'Necessary',
    hex: '#0EA5E9',
    description: 'Sleeping, toothbrush, fresh up, meals, daily essentials',
  },
  FUN: {
    id: 'FUN',
    label: 'Fun & Leisure',
    shortLabel: 'Fun',
    hex: '#8B5CF6',
    description: 'Movies, games, reading, socializing, rest',
  },
  WASTE: {
    id: 'WASTE',
    label: 'Time Waste',
    shortLabel: 'Waste',
    hex: '#F43F5E',
    description: 'Mindless scrolling, distraction, drift',
  },
};

export const CATEGORY_ORDER: ActivityCategory[] = [
  'PRODUCTIVITY',
  'NECESSARY',
  'FUN',
  'WASTE',
];

export const UNLOGGED_HEX = '#64748B';

export interface TimelineEntry {
  id: string;
  startTimestamp: number;
  endTimestamp: number;
  durationMinutes: number;
  title: string;
  category: ActivityCategory;
  aiReasoning: string;
  rolledUpDate: string | null;
}

export interface DailySummary {
  dateKey: string;
  totalLoggedMinutes: number;
  productivityMinutes: number;
  necessaryMinutes: number;
  funMinutes: number;
  wasteMinutes: number;
  productivityPct: number;
  necessaryPct: number;
  funPct: number;
  wastePct: number;
  calculatedAt: number;
}

export interface ActivityCacheRecord {
  phraseHash: string;
  normalizedPhrase: string;
  category: ActivityCategory;
  aiReasoning: string;
  source: 'user' | 'nano' | 'cloud' | 'rule';
  updatedAt: number;
}

export interface AppSettingsRecord {
  id: 'singleton';
  theme: ThemeMode;
  lastRollupDateKey: string | null;
  geminiApiKeys: string[];
  cloudModel: string;
  trendModel: string;
  autoPruneHours: number;
  updatedAt: number;
}

export interface ChronoPulseBackupPayload {
  schemaVersion: 1;
  exportedAt: number;
  app: 'ChronoPulse';
  timelineEntries: TimelineEntry[];
  dailySummaries: DailySummary[];
  activityCache: ActivityCacheRecord[];
  settings: Omit<AppSettingsRecord, 'geminiApiKeys'>;
}
