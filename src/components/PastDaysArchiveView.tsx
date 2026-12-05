import { useMemo, useState } from 'react';
import { BarChart3, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { generateWeeklyBalanceInsight, type WeeklyTrendInsight } from '../ai/geminiEngine';
import { CATEGORY_META, type DailySummary } from '../types/chrono';
import { calculateExactPercentages } from '../utils/timeBoundary';

type ArchiveRange = '7d' | '30d' | 'all';

interface PastDaysArchiveViewProps {
  summaries: DailySummary[];
  apiKeys: string[];
  trendModel: string;
}

function formatDuration(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hrs}h ${mins}m`;
}

export function PastDaysArchiveView({
  summaries,
  apiKeys,
  trendModel,
}: PastDaysArchiveViewProps) {
  const [range, setRange] = useState<ArchiveRange>('7d');
  const [trendInsight, setTrendInsight] = useState<WeeklyTrendInsight | null>(null);
  const [isGeneratingInsight, setIsGeneratingInsight] = useState(false);

  const visibleSummaries = useMemo(() => {
    if (range === '7d') return summaries.slice(0, 7);
    if (range === '30d') return summaries.slice(0, 30);
    return summaries;
  }, [range, summaries]);

  const aggregateStats = useMemo(() => {
    const prodMins = visibleSummaries.reduce((s, d) => s + d.productivityMinutes, 0);
    const necMins = visibleSummaries.reduce((s, d) => s + (d.necessaryMinutes ?? 0), 0);
    const funMins = visibleSummaries.reduce((s, d) => s + d.funMinutes, 0);
    const wasteMins = visibleSummaries.reduce((s, d) => s + d.wasteMinutes, 0);
    const totalMins = prodMins + necMins + funMins + wasteMins;
    const pct = calculateExactPercentages(prodMins, funMins, wasteMins, necMins);
    return {
      prodMins,
      necMins,
      funMins,
      wasteMins,
      totalMins,
      ...pct,
    };
  }, [visibleSummaries]);

  const chartData = useMemo(
    () =>
      visibleSummaries
        .slice()
        .reverse()
        .map((day) => ({
          date: day.dateKey.slice(5), // MM-DD
          fullDate: day.dateKey,
          Productivity: day.productivityPct,
          Necessary: day.necessaryPct ?? 0,
          Fun: day.funPct,
          Waste: day.wastePct,
        })),
    [visibleSummaries]
  );

  const handleGenerateInsight = async () => {
    setIsGeneratingInsight(true);
    try {
      const insight = await generateWeeklyBalanceInsight(visibleSummaries, {
        apiKeys,
        trendModel,
      });
      setTrendInsight(insight);
    } finally {
      setIsGeneratingInsight(false);
    }
  };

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
          ).map((item) => {
            const active = range === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setRange(item.id)}
                className={`relative rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'text-[var(--cp-text)]'
                    : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="chronopulse-archive-range"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-lg bg-[var(--cp-surface-elevated)]"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Aggregate KPI Cards */}
      {visibleSummaries.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-4">
            <p className="text-xs text-[var(--cp-text-muted)]">Total Tracked ({range.toUpperCase()})</p>
            <p className="mt-1 font-mono text-xl font-bold text-[var(--cp-text)]">
              {formatDuration(aggregateStats.totalMins)}
            </p>
            <p className="text-[11px] text-[var(--cp-text-subtle)]">
              Across {visibleSummaries.length} archived {visibleSummaries.length === 1 ? 'day' : 'days'}
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4">
            <p className="text-xs text-[var(--cp-text-muted)]">Productivity</p>
            <p className="mt-1 font-mono text-xl font-bold text-emerald-400">
              {aggregateStats.productivityPct}%
            </p>
            <p className="font-mono text-[11px] text-[var(--cp-text-subtle)]">
              {formatDuration(aggregateStats.prodMins)} invested
            </p>
          </div>

          <div className="rounded-2xl border border-sky-500/25 bg-sky-500/5 p-4">
            <p className="text-xs text-[var(--cp-text-muted)]">Daily Necessities</p>
            <p className="mt-1 font-mono text-xl font-bold text-sky-400">
              {aggregateStats.necessaryPct}%
            </p>
            <p className="font-mono text-[11px] text-[var(--cp-text-subtle)]">
              {formatDuration(aggregateStats.necMins)} essential
            </p>
          </div>

          <div className="rounded-2xl border border-violet-500/25 bg-violet-500/5 p-4">
            <p className="text-xs text-[var(--cp-text-muted)]">Fun &amp; Leisure</p>
            <p className="mt-1 font-mono text-xl font-bold text-violet-400">
              {aggregateStats.funPct}%
            </p>
            <p className="font-mono text-[11px] text-[var(--cp-text-subtle)]">
              {formatDuration(aggregateStats.funMins)} invested
            </p>
          </div>

          <div className="rounded-2xl border border-rose-500/25 bg-rose-500/5 p-4">
            <p className="text-xs text-[var(--cp-text-muted)]">Time Waste</p>
            <p className="mt-1 font-mono text-xl font-bold text-rose-400">
              {aggregateStats.wastePct}%
            </p>
            <p className="font-mono text-[11px] text-[var(--cp-text-subtle)]">
              {formatDuration(aggregateStats.wasteMins)} lost
            </p>
          </div>
        </div>
      )}

      {/* Recharts Stacked Percentage Bar Chart + Tier 3 Weekly Trend AI */}
      {visibleSummaries.length > 0 && (
        <section className="space-y-4 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-violet-400" />
              <h3 className="text-sm font-semibold text-[var(--cp-text)]">
                100% Stacked Category Balance ({range.toUpperCase()})
              </h3>
            </div>
            <button
              type="button"
              disabled={isGeneratingInsight}
              onClick={handleGenerateInsight}
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/35 bg-violet-500/10 px-3 py-1.5 text-xs font-medium text-violet-300 transition hover:bg-violet-500/20 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{isGeneratingInsight ? 'Analyzing Percentages...' : 'Analyze Balance Trends'}</span>
            </button>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                  contentStyle={{
                    backgroundColor: 'var(--cp-surface)',
                    borderColor: 'var(--cp-border)',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: 'var(--cp-text)',
                  }}
                  formatter={(value, name) => [`${value ?? 0}%`, String(name)]}
                />
                <Bar dataKey="Productivity" stackId="day" fill={CATEGORY_META.PRODUCTIVITY.hex} />
                <Bar dataKey="Necessary" stackId="day" fill={CATEGORY_META.NECESSARY.hex} />
                <Bar dataKey="Fun" stackId="day" fill={CATEGORY_META.FUN.hex} />
                <Bar
                  dataKey="Waste"
                  stackId="day"
                  fill={CATEGORY_META.WASTE.hex}
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {trendInsight && (
            <div className="rounded-2xl border border-violet-500/25 bg-violet-500/5 p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--cp-text)]">
                  {trendInsight.headline}
                </span>
                <span className="rounded-full border border-[var(--cp-border)] bg-[var(--cp-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--cp-text-muted)]">
                  {trendInsight.sourceLabel}
                </span>
              </div>
              <p className="mt-1.5 text-[var(--cp-text-muted)]">{trendInsight.insight}</p>
              <p className="mt-1 font-medium text-emerald-400">{trendInsight.suggestion}</p>
            </div>
          )}
        </section>
      )}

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
              Once a calendar day completes past 12:00 AM (or you load Demo Data / restore a JSON
              backup), its category totals and percentages will appear here—never individual task
              titles.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {visibleSummaries.map((day) => {
              const necPct = day.necessaryPct ?? 0;
              const necMins = day.necessaryMinutes ?? 0;
              return (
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
                        width: `${necPct}%`,
                        backgroundColor: CATEGORY_META.NECESSARY.hex,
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

                  <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                    <div>
                      <p className="text-[var(--cp-text-muted)]">Productivity</p>
                      <p className="font-mono font-semibold text-emerald-400">
                        {day.productivityPct}% ({formatDuration(day.productivityMinutes)})
                      </p>
                    </div>
                    <div>
                      <p className="text-[var(--cp-text-muted)]">Necessary</p>
                      <p className="font-mono font-semibold text-sky-400">
                        {necPct}% ({formatDuration(necMins)})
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
              );
            })}
          </div>
        )}
      </section>
    </motion.div>
  );
}
