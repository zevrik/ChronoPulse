import { useState } from 'react';
import { format, subHours } from 'date-fns';
import { Clock } from 'lucide-react';
import { motion } from 'motion/react';
import { classifyActivityWithHybridAi } from '../ai/geminiEngine';
import { chronoDb } from '../db/chronoDb';
import {
  deleteTimelineEntry,
  lookupActivityCache,
  saveActivityCache,
  updateEntryCategory,
  upsertTimelineEntry,
} from '../db/chronoRepository';
import {
  CATEGORY_META,
  CATEGORY_ORDER,
  UNLOGGED_HEX,
  type ActivityCategory,
  type DailySummary,
  type TimelineEntry,
} from '../types/chrono';
import { classifyByLocalHeuristics } from '../utils/quickClassifier';
import { ActivityComposer, type GapPrefillRequest } from './ActivityComposer';
import { Live24hAnalyticsPanel } from './Live24hAnalyticsPanel';
import { RollingTimeline } from './RollingTimeline';

interface LivePulseViewProps {
  entries: TimelineEntry[];
  summaries: DailySummary[];
  nowMs: number;
  apiKeys: string[];
  cloudModel: string;
  onActivityMutated?: () => void;
}

export function LivePulseView({
  entries,
  summaries,
  nowMs,
  apiKeys,
  cloudModel,
  onActivityMutated,
}: LivePulseViewProps) {
  const [prefillRange, setPrefillRange] = useState<GapPrefillRequest | null>(null);

  const now = new Date(nowMs);
  const windowStart = subHours(now, 24);

  const handleSubmitEntry = async (input: {
    startTimestamp: number;
    endTimestamp: number;
    title: string;
    manualCategory: ActivityCategory | 'AUTO';
  }) => {
    const effectiveNow = Date.now();

    if (input.manualCategory !== 'AUTO') {
      const category = input.manualCategory;
      const aiReasoning = 'Selected manually in composer';
      await saveActivityCache(input.title, category, aiReasoning, 'user');
      await upsertTimelineEntry(
        {
          startTimestamp: input.startTimestamp,
          endTimestamp: input.endTimestamp,
          title: input.title,
          category,
          aiReasoning,
        },
        effectiveNow
      );
      onActivityMutated?.();
      return;
    }

    // Zero-latency path: check SHA-256 cache & confident local routine rules first (< 1ms)
    const cached = await lookupActivityCache(input.title);
    if (cached) {
      await upsertTimelineEntry(
        {
          startTimestamp: input.startTimestamp,
          endTimestamp: input.endTimestamp,
          title: input.title,
          category: cached.category,
          aiReasoning: `${cached.aiReasoning} (SHA-256 cache)`,
        },
        effectiveNow
      );
      onActivityMutated?.();
      return;
    }

    const fastRule = classifyByLocalHeuristics(input.title);
    if (fastRule.confident) {
      await saveActivityCache(input.title, fastRule.category, fastRule.aiReasoning, 'rule');
      await upsertTimelineEntry(
        {
          startTimestamp: input.startTimestamp,
          endTimestamp: input.endTimestamp,
          title: input.title,
          category: fastRule.category,
          aiReasoning: fastRule.aiReasoning,
        },
        effectiveNow
      );
      onActivityMutated?.();
      return;
    }

    // Optimistic Instant-Log: show entry immediately on timeline, refine asynchronously with Gemini
    const entryId = globalThis.crypto.randomUUID();
    const hasAi =
      apiKeys.length > 0 ||
      (typeof window !== 'undefined' &&
        Boolean((window as unknown as { LanguageModel?: unknown }).LanguageModel));

    await upsertTimelineEntry(
      {
        id: entryId,
        startTimestamp: input.startTimestamp,
        endTimestamp: input.endTimestamp,
        title: input.title,
        category: fastRule.category,
        aiReasoning: hasAi ? 'Refining with Gemini AI...' : fastRule.aiReasoning,
      },
      effectiveNow
    );
    onActivityMutated?.();

    if (hasAi) {
      void classifyActivityWithHybridAi(input.title, {
        apiKeys,
        cloudModel,
      }).then(async (refined) => {
        const existing = await chronoDb.timelineEntries.get(entryId);
        // Respect if user already overrode manually before AI returned
        if (existing && existing.aiReasoning.includes('Refining with Gemini AI')) {
          await upsertTimelineEntry(
            {
              id: entryId,
              startTimestamp: existing.startTimestamp,
              endTimestamp: existing.endTimestamp,
              title: existing.title,
              category: refined.category,
              aiReasoning: refined.aiReasoning,
            },
            Date.now()
          );
          onActivityMutated?.();
        }
      });
    }
  };

  const handleOverrideCategory = async (id: string, nextCategory: ActivityCategory) => {
    await updateEntryCategory(id, nextCategory, Date.now());
    onActivityMutated?.();
  };

  const handleDeleteEntry = async (id: string) => {
    await deleteTimelineEntry(id, Date.now());
    onActivityMutated?.();
  };

  const handleLogGap = (startTimestamp: number, endTimestamp: number) => {
    setPrefillRange({
      startTimestamp,
      endTimestamp,
      requestId: Date.now(),
    });
  };

  return (
    <motion.div
      key="live-view"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      {/* Window Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] px-4 py-3 sm:px-5">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
            <Clock className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-medium text-[var(--cp-text-muted)]">
              Active Rolling 24-Hour Window ({entries.length} entries)
            </p>
            <p className="font-mono text-xs font-semibold text-[var(--cp-text)] sm:text-sm">
              {format(windowStart, 'MMM d, HH:mm')} → {format(now, 'MMM d, HH:mm')} (Now)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          {CATEGORY_ORDER.map((cat) => (
            <span key={cat} className="inline-flex items-center gap-1.5 text-[var(--cp-text-muted)]">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: CATEGORY_META[cat].hex }}
              />
              <span>{CATEGORY_META[cat].shortLabel}</span>
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5 text-[var(--cp-text-muted)]">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: UNLOGGED_HEX }} />
            <span>Unlogged</span>
          </span>
        </div>
      </div>

      {/* Main Two-Column SaaS Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7 xl:col-span-8">
          <ActivityComposer
            nowMs={nowMs}
            existingEntries={entries}
            prefillRange={prefillRange}
            onSubmitEntry={handleSubmitEntry}
          />

          <RollingTimeline
            entries={entries}
            nowMs={nowMs}
            onLogGap={handleLogGap}
            onOverrideCategory={handleOverrideCategory}
            onDeleteEntry={handleDeleteEntry}
          />
        </div>

        <Live24hAnalyticsPanel
          entries={entries}
          summaries={summaries}
          nowMs={nowMs}
          apiKeys={apiKeys}
          cloudModel={cloudModel}
        />
      </div>
    </motion.div>
  );
}
