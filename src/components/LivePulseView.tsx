import { useMemo, useState } from 'react';
import { format, subHours } from 'date-fns';
import { Clock, Filter } from 'lucide-react';
import { motion } from 'motion/react';
import { classifyActivityWithHybridAi } from '../ai/geminiEngine';
import { chronoDb } from '../db/chronoDb';
import {
  deleteTimelineEntry,
  lookupActivityCache,
  saveActivityCache,
  updateEntryCategory,
  updateEntryContextLabel,
  upsertTimelineEntry,
} from '../db/chronoRepository';
import {
  CATEGORY_META,
  CATEGORY_ORDER,
  CONTEXT_LABELS,
  CONTEXT_META,
  UNLOGGED_HEX,
  type ActivityCategory,
  type CoachingGoal,
  type ContextLabel,
  type DailySummary,
  type RoutineSignatureRecord,
  type TimelineEntry,
} from '../types/chrono';
import { classifyByLocalHeuristics } from '../utils/quickClassifier';
import { ActivityComposer, type GapPrefillRequest } from './ActivityComposer';
import { Live24hAnalyticsPanel } from './Live24hAnalyticsPanel';
import { RollingTimeline } from './RollingTimeline';

interface LivePulseViewProps {
  entries: TimelineEntry[];
  summaries: DailySummary[];
  goals: CoachingGoal[];
  signatures: RoutineSignatureRecord[];
  nowMs: number;
  apiKeys: string[];
  cloudModel: string;
  onActivityMutated?: () => void;
}

export function LivePulseView({
  entries,
  summaries,
  goals,
  signatures,
  nowMs,
  apiKeys,
  cloudModel,
  onActivityMutated,
}: LivePulseViewProps) {
  const [prefillRange, setPrefillRange] = useState<GapPrefillRequest | null>(null);
  const [contextFilter, setContextFilter] = useState<ContextLabel | 'all'>('all');

  const now = new Date(nowMs);
  const windowStart = subHours(now, 24);

  const filteredEntries = useMemo(() => {
    if (contextFilter === 'all') return entries;
    return entries.filter((e) => e.contextLabel === contextFilter);
  }, [entries, contextFilter]);

  const handleSubmitEntry = async (input: {
    startTimestamp: number;
    endTimestamp: number;
    title: string;
    manualCategory: ActivityCategory | 'AUTO';
    contextLabel: ContextLabel | null;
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
          contextLabel: input.contextLabel,
          aiReasoning,
        },
        effectiveNow
      );
      onActivityMutated?.();
      return;
    }

    const cached = await lookupActivityCache(input.title);
    if (cached) {
      await upsertTimelineEntry(
        {
          startTimestamp: input.startTimestamp,
          endTimestamp: input.endTimestamp,
          title: input.title,
          category: cached.category,
          contextLabel: input.contextLabel,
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
          contextLabel: input.contextLabel,
          aiReasoning: fastRule.aiReasoning,
        },
        effectiveNow
      );
      onActivityMutated?.();
      return;
    }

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
        contextLabel: input.contextLabel,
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
        if (existing && existing.aiReasoning.includes('Refining with Gemini AI')) {
          await upsertTimelineEntry(
            {
              id: entryId,
              startTimestamp: existing.startTimestamp,
              endTimestamp: existing.endTimestamp,
              title: existing.title,
              category: refined.category,
              contextLabel: existing.contextLabel ?? input.contextLabel,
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

  const handleOverrideContext = async (id: string, nextContext: ContextLabel | null) => {
    await updateEntryContextLabel(id, nextContext, Date.now());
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
      className="space-y-5"
    >
      {/* Window Status Strip + Optional Context Filter */}
      <div className="space-y-3 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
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
              <span
                key={cat}
                className="inline-flex items-center gap-1.5 text-[var(--cp-text-muted)]"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: CATEGORY_META[cat].hex }}
                />
                <span>{CATEGORY_META[cat].shortLabel}</span>
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5 text-[var(--cp-text-muted)]">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: UNLOGGED_HEX }}
              />
              <span>Unlogged</span>
            </span>
          </div>
        </div>

        {/* Context-Aware Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--cp-border)]/70 pt-2.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--cp-text-subtle)]">
            <Filter className="h-3 w-3" />
            <span>Filter Context:</span>
          </span>
          <button
            type="button"
            onClick={() => setContextFilter('all')}
            className={`rounded-lg px-2.5 py-0.5 text-[11px] font-medium transition ${
              contextFilter === 'all'
                ? 'bg-[var(--cp-surface-elevated)] text-[var(--cp-text)] ring-1 ring-[var(--cp-border)]'
                : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
            }`}
          >
            All ({entries.length})
          </button>
          {CONTEXT_LABELS.map((ctx) => {
            const cMeta = CONTEXT_META[ctx];
            const count = entries.filter((e) => e.contextLabel === ctx).length;
            const active = contextFilter === ctx;
            return (
              <button
                key={ctx}
                type="button"
                onClick={() => setContextFilter(ctx)}
                className={`rounded-lg px-2.5 py-0.5 text-[11px] font-medium transition ${
                  active
                    ? 'ring-1'
                    : 'border border-[var(--cp-border)] text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                }`}
                style={
                  active
                    ? {
                        backgroundColor: `${cMeta.hex}20`,
                        color: cMeta.hex,
                        borderColor: cMeta.hex,
                      }
                    : undefined
                }
              >
                #{cMeta.label.toLowerCase()} ({count})
              </button>
            );
          })}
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
            entries={filteredEntries}
            nowMs={nowMs}
            contextFilter={contextFilter}
            onLogGap={handleLogGap}
            onOverrideCategory={handleOverrideCategory}
            onOverrideContext={handleOverrideContext}
            onDeleteEntry={handleDeleteEntry}
          />
        </div>

        <Live24hAnalyticsPanel
          entries={filteredEntries}
          summaries={summaries}
          goals={goals}
          signatures={signatures}
          nowMs={nowMs}
          apiKeys={apiKeys}
          cloudModel={cloudModel}
        />
      </div>
    </motion.div>
  );
}
