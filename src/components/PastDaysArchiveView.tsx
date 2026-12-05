import { useMemo, useState } from 'react';
import { BarChart3, Lock, ShieldCheck } from 'lucide-react';
import { motion } from 'motion/react';
import { CATEGORY_META, type DailySummary } from '../types/chrono';

type ArchiveRange = '7d' | '30d' | 'all';

interface PastDaysArchiveViewProps {
  summaries: DailySummary[];
}

function formatDuration(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hrs}h ${mins}m`;
}

export function PastDaysArchiveView({ summaries }: PastDaysArchiveViewProps) {
  const [range, setRange] = useState<ArchiveRange>('7d');

  const visibleSummaries = useMemo(() => {
    if (range === '7d') return summaries.slice(0, 7);
    if (range === '30d') return summaries.slice(0, 30);
    return summaries;
  }, [range, summaries]);

  return (
    <motion.div
      key="archive-view"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="space-y-6"
    >
      {/* Strict Data Boundary Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-500/25 bg-violet-500/5 px-4 py-3.5 sm:px-5">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
            <Lock className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[var(--cp-text)]">
              Past Days Archive — Aggregated Totals Only
            </h2>
            <p className="text-xs text-[var(--cp-text-muted)]">
              Zero granular task descriptions are retained after the 12:00 AM daily rollup.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-1">
          {(
            [
              { id: '7d', label: 'Last 7 Days' },
              { id: '30d', label: 'Last 30 Days' },
              { id: 'all', label: 'All Time' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setRange(item.id)}
              className={`rounded-lg px-3 py-1 text-xs font-medium transition ${
                range === item.id
                  ? 'bg-[var(--cp-surface-elevated)] text-[var(--cp-text)]'
                  : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Daily Summary Cards from IndexedDB */}
      <section className="rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-violet-400" />
            <h3 className="text-sm font-semibold text-[var(--cp-text)]">
              Daily Category Investments ({range.toUpperCase()})
            </h3>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--cp-text-muted)]">
            <ShieldCheck className="h-3 w-3 text-emerald-400" />
            {summaries.length} days persisted in IndexedDB
          </span>
        </div>

        {visibleSummaries.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/40 px-5 py-10 text-center">
            <p className="text-sm font-medium text-[var(--cp-text)]">
              No past-day rollups archived yet
            </p>
            <p className="mt-1 text-xs text-[var(--cp-text-muted)]">
              Once a calendar day completes past 12:00 AM (or you restore a JSON backup), its
              category totals and percentages will appear here—never individual task titles.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {visibleSummaries.map((day) => (
              <article
                key={day.dateKey}
                className="space-y-3 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/50 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm font-semibold text-[var(--cp-text)]">
                    {day.dateKey}
                  </span>
                  <span className="text-xs text-[var(--cp-text-muted)]">
                    {formatDuration(day.totalLoggedMinutes)} logged
                  </span>
                </div>

                {/* 100% Stacked Bar */}
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--cp-border)]">
                  <div
                    style={{
                      width: `${day.productivityPct}%`,
                      backgroundColor: CATEGORY_META.PRODUCTIVITY.hex,
                    }}
                  />
                  <div
                    style={{
                      width: `${day.funPct}%`,
                      backgroundColor: CATEGORY_META.FUN.hex,
                    }}
                  />
                  <div
                    style={{
                      width: `${day.wastePct}%`,
                      backgroundColor: CATEGORY_META.WASTE.hex,
                    }}
                  />
                </div>

                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <p className="text-[var(--cp-text-muted)]">Productivity</p>
                    <p className="font-mono font-semibold text-emerald-400">
                      {day.productivityPct}% ({formatDuration(day.productivityMinutes)})
                    </p>
                  </div>
                  <div>
                    <p className="text-[var(--cp-text-muted)]">Fun</p>
                    <p className="font-mono font-semibold text-violet-400">
                      {day.funPct}% ({formatDuration(day.funMinutes)})
                    </p>
                  </div>
                  <div>
                    <p className="text-[var(--cp-text-muted)]">Waste</p>
                    <p className="font-mono font-semibold text-rose-400">
                      {day.wastePct}% ({formatDuration(day.wasteMinutes)})
                    </p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </motion.div>
  );
}
