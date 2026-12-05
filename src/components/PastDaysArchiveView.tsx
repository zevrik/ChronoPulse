import { useState } from 'react';
import { BarChart3, Lock, ShieldCheck } from 'lucide-react';
import { motion } from 'motion/react';
import { CATEGORY_META, type DailySummary } from '../types/chrono';

type ArchiveRange = '7d' | '30d' | 'all';

const SAMPLE_ARCHIVED_DAYS: DailySummary[] = [
  {
    dateKey: '2026-12-04',
    totalLoggedMinutes: 745,
    productivityMinutes: 435,
    funMinutes: 200,
    wasteMinutes: 110,
    productivityPct: 58,
    funPct: 27,
    wastePct: 15,
    calculatedAt: 0,
  },
  {
    dateKey: '2026-12-03',
    totalLoggedMinutes: 660,
    productivityMinutes: 422,
    funMinutes: 158,
    wasteMinutes: 80,
    productivityPct: 64,
    funPct: 24,
    wastePct: 12,
    calculatedAt: 0,
  },
];

function formatDuration(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hrs}h ${mins}m`;
}

export function PastDaysArchiveView() {
  const [range, setRange] = useState<ArchiveRange>('7d');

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

      {/* Preview Daily Summary Cards */}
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
            Preview Layout • Live IndexedDB Rollups in Phase 2 &amp; 4
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {SAMPLE_ARCHIVED_DAYS.map((day) => (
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
      </section>
    </motion.div>
  );
}
