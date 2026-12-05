import { useState } from 'react';
import { format, subHours } from 'date-fns';
import { Clock, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { classifyActivityWithHybridAi } from '../ai/geminiEngine';
import {
  deleteTimelineEntry,
  saveActivityCache,
  updateEntryCategory,
  upsertTimelineEntry,
} from '../db/chronoRepository';
import {
  CATEGORY_META,
  UNLOGGED_HEX,
  type ActivityCategory,
  type TimelineEntry,
} from '../types/chrono';
import { computeLive24hTotals } from '../utils/timeBoundary';
import { ActivityComposer, type GapPrefillRequest } from './ActivityComposer';
import { RollingTimeline } from './RollingTimeline';

const CATEGORY_ORDER: ActivityCategory[] = ['PRODUCTIVITY', 'FUN', 'WASTE'];
const RING_CIRCUMFERENCE = 2 * Math.PI * 46; // 289.0265

interface LivePulseViewProps {
  entries: TimelineEntry[];
  nowMs: number;
  apiKeys: string[];
  cloudModel: string;
  onActivityMutated?: () => void;
}

function formatDurationShort(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function LivePulseView({
  entries,
  nowMs,
  apiKeys,
  cloudModel,
  onActivityMutated,
}: LivePulseViewProps) {
  const [prefillRange, setPrefillRange] = useState<GapPrefillRequest | null>(null);

  const now = new Date(nowMs);
  const windowStart = subHours(now, 24);
  const breakdown = computeLive24hTotals(entries, nowMs);

  const minutesByCat: Record<ActivityCategory, number> = {
    PRODUCTIVITY: breakdown.productivityMinutes,
    FUN: breakdown.funMinutes,
    WASTE: breakdown.wasteMinutes,
  };

  const pctByCat: Record<ActivityCategory, number> = {
    PRODUCTIVITY: breakdown.productivityPct,
    FUN: breakdown.funPct,
    WASTE: breakdown.wastePct,
  };

  let runningOffset = 0;
  const ringSegments = CATEGORY_ORDER.map((cat) => {
    const pct = pctByCat[cat];
    const length = (pct / 100) * RING_CIRCUMFERENCE;
    const segment = {
      cat,
      hex: CATEGORY_META[cat].hex,
      length,
      offset: -runningOffset,
    };
    runningOffset += length;
    return segment;
  });

  const handleSubmitEntry = async (input: {
    startTimestamp: number;
    endTimestamp: number;
    title: string;
    manualCategory: ActivityCategory | 'AUTO';
  }) => {
    const effectiveNow = Date.now();
    let category: ActivityCategory;
    let aiReasoning: string;

    if (input.manualCategory === 'AUTO') {
      const classified = await classifyActivityWithHybridAi(input.title, {
        apiKeys,
        cloudModel,
      });
      category = classified.category;
      aiReasoning = classified.aiReasoning;
    } else {
      category = input.manualCategory;
      aiReasoning = 'Selected manually in composer';
      await saveActivityCache(input.title, category, aiReasoning, 'user');
    }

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
        {/* Left: Interactive Composer + Continuous Rolling Timeline Rail */}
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

        {/* Right: Live 24h Pulse Ring */}
        <aside className="space-y-5 lg:col-span-5 xl:col-span-4">
          <section className="sticky top-24 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[var(--cp-text)]">
                  24h Behavioral Balance
                </h2>
                <p className="text-xs text-[var(--cp-text-muted)]">
                  {breakdown.totalLoggedMinutes > 0
                    ? `${formatDurationShort(breakdown.totalLoggedMinutes)} logged • ${formatDurationShort(breakdown.unloggedMinutes)} unlogged`
                    : 'Log an entry to compute your live 24h ring'}
                </p>
              </div>
              <Sparkles className="h-4 w-4 text-emerald-400" />
            </div>

            <div className="my-4 flex items-center justify-center">
              <div className="relative flex h-44 w-44 items-center justify-center">
                <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
                  <circle
                    cx="60"
                    cy="60"
                    r="46"
                    fill="none"
                    stroke="var(--cp-border)"
                    strokeWidth="12"
                  />
                  {breakdown.totalLoggedMinutes > 0 &&
                    ringSegments.map((seg) =>
                      seg.length > 0 ? (
                        <circle
                          key={seg.cat}
                          cx="60"
                          cy="60"
                          r="46"
                          fill="none"
                          stroke={seg.hex}
                          strokeWidth="12"
                          strokeDasharray={`${seg.length} ${RING_CIRCUMFERENCE}`}
                          strokeDashoffset={seg.offset}
                        />
                      ) : null
                    )}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-xl font-bold tracking-tight text-[var(--cp-text)]">
                    {breakdown.totalLoggedMinutes > 0
                      ? formatDurationShort(breakdown.totalLoggedMinutes)
                      : '0m'}
                  </span>
                  <span className="text-[11px] font-medium text-[var(--cp-text-muted)]">
                    Rolling 24h
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              {CATEGORY_ORDER.map((cat) => {
                const meta = CATEGORY_META[cat];
                const pct = pctByCat[cat];
                const mins = minutesByCat[cat];
                return (
                  <div
                    key={cat}
                    className="flex items-center justify-between rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/50 px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: meta.hex }}
                      />
                      <span className="text-xs font-medium text-[var(--cp-text)]">
                        {meta.label}
                      </span>
                    </div>
                    <span className="font-mono text-xs font-semibold text-[var(--cp-text-muted)]">
                      {pct}% ({formatDurationShort(mins)})
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </aside>
      </div>
    </motion.div>
  );
}
