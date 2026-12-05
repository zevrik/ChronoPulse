export type ActivityCategory = 'PRODUCTIVITY' | 'NECESSARY' | 'FUN' | 'WASTE';

export type ContextLabel = 'work' | 'personal' | 'health' | 'study' | 'project';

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

export interface ContextMeta {
  id: ContextLabel;
  label: string;
  hex: string;
}

export const CONTEXT_LABELS: ContextLabel[] = [
  'work',
  'study',
  'project',
  'health',
  'personal',
];

export const CONTEXT_META: Record<ContextLabel, ContextMeta> = {
  work: { id: 'work', label: 'Work', hex: '#38BDF8' },
  study: { id: 'study', label: 'Study', hex: '#A78BFA' },
  project: { id: 'project', label: 'Project', hex: '#34D399' },
  health: { id: 'health', label: 'Health', hex: '#FB7185' },
  personal: { id: 'personal', label: 'Personal', hex: '#FBBF24' },
};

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

export type CoachingGoalId =
  | 'increase_deep_work'
  | 'sleep_better'
  | 'cut_time_waste'
  | 'study_consistency'
  | 'creative_balance';

export interface CoachingGoal {
  id: CoachingGoalId;
  title: string;
  description: string;
  category: ActivityCategory;
  direction: 'at_least' | 'at_most';
  targetMinutesPerDay: number;
  enabled: boolean;
}

export const DEFAULT_COACHING_GOALS: CoachingGoal[] = [
  {
    id: 'increase_deep_work',
    title: 'Increase Deep Work',
    description: 'Daily focused Productivity & Creativity output',
    category: 'PRODUCTIVITY',
    direction: 'at_least',
    targetMinutesPerDay: 240,
    enabled: true,
  },
  {
    id: 'sleep_better',
    title: 'Sleep Better & Essentials',
    description: 'Protect nightly rest and daily necessities',
    category: 'NECESSARY',
    direction: 'at_least',
    targetMinutesPerDay: 450,
    enabled: true,
  },
  {
    id: 'cut_time_waste',
    title: 'Cut Time Waste',
    description: 'Keep passive scrolling & drift below cap',
    category: 'WASTE',
    direction: 'at_most',
    targetMinutesPerDay: 30,
    enabled: true,
  },
  {
    id: 'study_consistency',
    title: 'Daily Learning Sprint',
    description: 'Consistent study or skill-building blocks',
    category: 'PRODUCTIVITY',
    direction: 'at_least',
    targetMinutesPerDay: 90,
    enabled: false,
  },
  {
    id: 'creative_balance',
    title: 'Intentional Recharge',
    description: 'Healthy guilt-free leisure & hobbies',
    category: 'FUN',
    direction: 'at_least',
    targetMinutesPerDay: 60,
    enabled: false,
  },
];

export interface TimelineEntry {
  id: string;
  startTimestamp: number;
  endTimestamp: number;
  durationMinutes: number;
  title: string;
  category: ActivityCategory;
  contextLabel?: ContextLabel | null;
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
  longestProductiveSessionMinutes?: number;
  idleMinutes?: number;
  contextMinutes?: Partial<Record<ContextLabel, number>>;
  calculatedAt: number;
}

export interface HourlyMetricRecord {
  id: string; // `${dateKey}-${hour}`
  dateKey: string;
  weekday: number; // 0 = Sun .. 6 = Sat
  hour: number; // 0..23
  productivityMinutes: number;
  necessaryMinutes: number;
  funMinutes: number;
  wasteMinutes: number;
  contextMinutes?: Partial<Record<ContextLabel, number>>;
}

export interface RoutineSignatureRecord {
  signatureKey: string; // `${normalizedPhrase}::${hourBucket}`
  normalizedPhrase: string;
  displayLabel: string;
  category: ActivityCategory;
  contextLabel?: ContextLabel | null;
  hourBucket: number; // 0..23
  avgStartMinutesOfDay: number; // 0..1439
  avgDurationMinutes: number;
  occurrences: number;
  lastSeenDateKey: string;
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
  coachingGoals?: CoachingGoal[];
  updatedAt: number;
}

export interface ChronoPulseBackupPayload {
  schemaVersion: 1;
  exportedAt: number;
  app: 'ChronoPulse';
  timelineEntries: TimelineEntry[];
  dailySummaries: DailySummary[];
  activityCache: ActivityCacheRecord[];
  hourlyMetrics?: HourlyMetricRecord[];
  routineSignatures?: RoutineSignatureRecord[];
  settings: Omit<AppSettingsRecord, 'geminiApiKeys'>;
}
