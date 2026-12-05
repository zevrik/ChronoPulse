import { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  CalendarRange,
  Filter,
  Lock,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  generatePerformanceReport,
  generateWeeklyBalanceInsight,
  type PerformanceReport,
  type WeeklyTrendInsight,
} from '../ai/geminiEngine';
import {
  CATEGORY_META,
  CONTEXT_LABELS,
  CONTEXT_META,
  type CoachingGoal,
  type ContextLabel,
  type DailySummary,
  type HourlyMetricRecord,
  type RoutineSignatureRecord,
  type TimelineEntry,
} from '../types/chrono';
import {
  comparePeriods,
  evaluateGoalProgress,
} from '../utils/analyticsEngine';
import { calculateExactPercentages } from '../utils/timeBoundary';
import { CoachingGoalsEditor } from './CoachingGoalsEditor';
import { WeekdayHourHeatmap } from './WeekdayHourHeatmap';

type ArchiveRange = '7d' | '30d' | 'all';

interface PastDaysArchiveViewProps {
  summaries: DailySummary[];
  liveEntries: TimelineEntry[];
  hourlyMetrics: HourlyMetricRecord[];
  signatures: RoutineSignatureRecord[];
  goals: CoachingGoal[];
  nowMs: number;
  apiKeys: string[];
  trendModel: string;
  onSaveGoals: (goals: CoachingGoal[]) => Promise<void>;
}

function formatDuration(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hrs}h ${mins}m`;
}

export function PastDaysArchiveView({
  summaries,
  liveEntries,
  hourlyMetrics,
  signatures,
  goals,
  nowMs,
  apiKeys,
  trendModel,
  onSaveGoals,
}: PastDaysArchiveViewProps) {
  const [range, setRange] = useState<ArchiveRange>('7d');
  const [contextFilter, setContextFilter] = useState<ContextLabel | 'all'>('all');
  const [comparisonMode, setComparisonMode] = useState<'week' | 'month'>('week');
  const [trendInsight, setTrendInsight] = useState<WeeklyTrendInsight | null>(null);
  const [isGeneratingInsight, setIsGeneratingInsight] = useState(false);
  const [report, setReport] = useState<PerformanceReport | null>(null);
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);

  const visibleSummaries = useMemo(() => {
    const sliced =
      range === '7d' ? summaries.slice(0, 7) : range === '30d' ? summaries.slice(0, 30) : summaries;

    if (contextFilter === 'all') return sliced;
    return sliced.filter((day) => (day.contextMinutes?.[contextFilter] ?? 0) > 0);
  }, [range, summaries, contextFilter]);

  const aggregateStats = useMemo(() => {
    let prodMins = 0;
    let necMins = 0;
    let funMins = 0;
    let wasteMins = 0;
    let maxSession = 0;
    let totalIdle = 0;

    for (const day of visibleSummaries) {
      if (contextFilter === 'all') {
        prodMins += day.productivityMinutes;
        necMins += day.necessaryMinutes ?? 0;
        funMins += day.funMinutes;
        wasteMins += day.wasteMinutes;
      } else {
        const ctxMins = day.contextMinutes?.[contextFilter] ?? 0;
        const dayTotal = Math.max(1, day.totalLoggedMinutes);
        prodMins += Math.round((day.productivityMinutes / dayTotal) * ctxMins);
        necMins += Math.round(((day.necessaryMinutes ?? 0) / dayTotal) * ctxMins);
        funMins += Math.round((day.funMinutes / dayTotal) * ctxMins);
        wasteMins += Math.round((day.wasteMinutes / dayTotal) * ctxMins);
      }
      maxSession = Math.max(maxSession, day.longestProductiveSessionMinutes ?? 0);
      totalIdle += day.idleMinutes ?? Math.max(0, 1440 - day.totalLoggedMinutes);
    }

    const totalMins = prodMins + necMins + funMins + wasteMins;
    const pct = calculateExactPercentages(prodMins, funMins, wasteMins, necMins);
    const avgIdle =
      visibleSummaries.length > 0 ? Math.round(totalIdle / visibleSummaries.length) : 0;

    return {
      prodMins,
      necMins,
      funMins,
      wasteMins,
      totalMins,
      maxSession,
      avgIdle,
      ...pct,
    };
  }, [visibleSummaries, contextFilter]);

  const chartData = useMemo(
    () =>
      visibleSummaries
        .slice()
        .reverse()
        .map((day) => ({
          date: day.dateKey.slice(5),
          fullDate: day.dateKey,
          Productivity: day.productivityPct,
          Necessary: day.necessaryPct ?? 0,
          Fun: day.funPct,
          Waste: day.wastePct,
          longestSession: day.longestProductiveSessionMinutes ?? 0,
          idleMinutes: day.idleMinutes ?? Math.max(0, 1440 - day.totalLoggedMinutes),
        })),
    [visibleSummaries]
  );

  const goalEvaluations = useMemo(
    () => evaluateGoalProgress(goals, summaries, liveEntries, nowMs),
    [goals, summaries, liveEntries, nowMs]
  );

  const periodComparison = useMemo(
    () => comparePeriods(summaries, comparisonMode, nowMs, contextFilter),
    [summaries, comparisonMode, nowMs, contextFilter]
  );

  const comparisonChartData = useMemo(
    () => [
      {
        category: 'Productivity',
        Current: periodComparison.current.productivityPct,
        Previous: periodComparison.previous.productivityPct,
      },
      {
        category: 'Necessary',
        Current: periodComparison.current.necessaryPct,
        Previous: periodComparison.previous.necessaryPct,
      },
      {
        category: 'Fun',
        Current: periodComparison.current.funPct,
        Previous: periodComparison.previous.funPct,
      },
      {
        category: 'Waste',
        Current: periodComparison.current.wastePct,
        Previous: periodComparison.previous.wastePct,
      },
    ],
    [periodComparison]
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

  const handleGenerateReport = async () => {
    setIsGeneratingReport(true);
    try {
      const nextReport = await generatePerformanceReport(comparisonMode, {
        summaries,
        liveEntries,
        signatures,
        goals,
        nowMs,
        contextFilter,
        apiKeys,
        trendModel,
      });
      setReport(nextReport);
    } finally {
      setIsGeneratingReport(false);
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
      {/* Top Privacy Boundary + Range Switcher + Context Filter */}
      <div className="space-y-3 rounded-2xl border border-violet-500/25 bg-violet-500/5 px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--cp-text)]">
                Past Days Archive &amp; Analytics Dashboard
              </h2>
              <p className="text-xs text-[var(--cp-text-muted)]">
                Only completed calendar days (before today) appear here—zero granular task text is
                retained after 12:00 AM.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-1">
            {(
              [
                { id: '7d', label: 'Weekly (7d)' },
                { id: '30d', label: 'Monthly (30d)' },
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

        {/* Context Filter Bar */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-violet-500/15 pt-2.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--cp-text-subtle)]">
            <Filter className="h-3 w-3" />
            <span>Context Report Filter:</span>
          </span>
          <button
            type="button"
            onClick={() => setContextFilter('all')}
            className={`rounded-lg px-2.5 py-0.5 text-[11px] font-medium transition ${
              contextFilter === 'all'
                ? 'bg-[var(--cp-surface)] text-[var(--cp-text)] ring-1 ring-[var(--cp-border)]'
                : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
            }`}
          >
            All Contexts
          </button>
          {CONTEXT_LABELS.map((ctx) => {
            const cMeta = CONTEXT_META[ctx];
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
                #{cMeta.label.toLowerCase()}
              </button>
            );
          })}
        </div>
      </div>

      {/* Configurable Coaching Goals */}
      <CoachingGoalsEditor
        goals={goals}
        evaluations={goalEvaluations}
        onSaveGoals={onSaveGoals}
      />

      {/* Aggregate KPI Cards */}
      {visibleSummaries.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-4">
            <p className="text-xs text-[var(--cp-text-muted)]">Tracked ({range.toUpperCase()})</p>
            <p className="mt-1 font-mono text-lg font-bold text-[var(--cp-text)]">
              {formatDuration(aggregateStats.totalMins)}
            </p>
            <p className="text-[11px] text-[var(--cp-text-subtle)]">
              {visibleSummaries.length} {visibleSummaries.length === 1 ? 'day' : 'days'}
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-4">
            <p className="text-xs text-[var(--cp-text-muted)]">Productivity</p>
            <p className="mt-1 font-mono text-lg font-bold text-emerald-400">
              {aggregateStats.productivityPct}%
            </p>
            <p className="font-mono text-[11px] text-[var(--cp-text-subtle)]">
              {formatDuration(aggregateStats.prodMins)}
            </p>
          </div>

          <div className="rounded-2xl border border-sky-500/25 bg-sky-500/5 p-4">
            <p className="text-xs text-[var(--cp-text-muted)]">Necessities</p>
            <p className="mt-1 font-mono text-lg font-bold text-sky-400">
              {aggregateStats.necessaryPct}%
            </p>
            <p className="font-mono text-[11px] text-[var(--cp-text-subtle)]">
              {formatDuration(aggregateStats.necMins)}
            </p>
          </div>

          <div className="rounded-2xl border border-violet-500/25 bg-violet-500/5 p-4">
            <p className="text-xs text-[var(--cp-text-muted)]">Fun &amp; Leisure</p>
            <p className="mt-1 font-mono text-lg font-bold text-violet-400">
              {aggregateStats.funPct}%
            </p>
            <p className="font-mono text-[11px] text-[var(--cp-text-subtle)]">
              {formatDuration(aggregateStats.funMins)}
            </p>
          </div>

          <div className="rounded-2xl border border-rose-500/25 bg-rose-500/5 p-4">
            <p className="text-xs text-[var(--cp-text-muted)]">Time Waste</p>
            <p className="mt-1 font-mono text-lg font-bold text-rose-400">
              {aggregateStats.wastePct}%
            </p>
            <p className="font-mono text-[11px] text-[var(--cp-text-subtle)]">
              {formatDuration(aggregateStats.wasteMins)}
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-4">
            <p className="text-xs text-[var(--cp-text-muted)]">Peak Focus / Idle</p>
            <p className="mt-1 font-mono text-lg font-bold text-emerald-400">
              {formatDuration(aggregateStats.maxSession)}
            </p>
            <p className="font-mono text-[11px] text-[var(--cp-text-subtle)]">
              avg {formatDuration(aggregateStats.avgIdle)} idle/d
            </p>
          </div>
        </div>
      )}

      {/* Recharts Category Balance + Longest Session & Idle-Time Trends */}
      {visibleSummaries.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-2">
          {/* 100% Stacked Category Balance */}
          <section className="space-y-4 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-violet-400" />
                <h3 className="text-sm font-semibold text-[var(--cp-text)]">
                  Category Balance ({range.toUpperCase()})
                </h3>
              </div>
              <button
                type="button"
                disabled={isGeneratingInsight}
                onClick={handleGenerateInsight}
                className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/35 bg-violet-500/10 px-3 py-1.5 text-xs font-medium text-violet-300 transition hover:bg-violet-500/20 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{isGeneratingInsight ? 'Analyzing...' : 'Analyze Balance'}</span>
              </button>
            </div>

            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                  <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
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
                  <Bar dataKey="Waste" stackId="day" fill={CATEGORY_META.WASTE.hex} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {trendInsight && (
              <div className="rounded-xl border border-violet-500/25 bg-violet-500/5 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--cp-text)]">{trendInsight.headline}</span>
                  <span className="rounded-full border border-[var(--cp-border)] bg-[var(--cp-surface)] px-2 py-0.5 text-[10px] text-[var(--cp-text-muted)]">
                    {trendInsight.sourceLabel}
                  </span>
                </div>
                <p className="mt-1 text-[var(--cp-text-muted)]">{trendInsight.insight}</p>
                <p className="mt-1 font-medium text-emerald-400">{trendInsight.suggestion}</p>
              </div>
            )}
          </section>

          {/* Longest Productive Session & Idle-Time Trends */}
          <section className="space-y-4 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-emerald-400" />
                <div>
                  <h3 className="text-sm font-semibold text-[var(--cp-text)]">
                    Longest Productive Session &amp; Idle Trends
                  </h3>
                  <p className="text-[11px] text-[var(--cp-text-muted)]">
                    Session depth (Emerald bars) vs. daily unlogged/idle minutes (Slate line)
                  </p>
                </div>
              </div>
            </div>

            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 8, right: 8, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                  <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v) => `${v}m`} tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--cp-surface)',
                      borderColor: 'var(--cp-border)',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: 'var(--cp-text)',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    name="Longest Focus (m)"
                    dataKey="longestSession"
                    fill="#10B981"
                    radius={[4, 4, 0, 0]}
                    barSize={18}
                  />
                  <Line
                    name="Idle Time (m)"
                    type="monotone"
                    dataKey="idleMinutes"
                    stroke="#94A3B8"
                    strokeWidth={2}
                    dot={{ r: 3, fill: '#94A3B8' }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}

      {/* Period Comparison + End-of-Week / End-of-Month AI Performance Report */}
      <section className="space-y-4 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarRange className="h-4 w-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--cp-text)]">
                Period Comparison &amp; AI Performance Report
              </h3>
              <p className="text-[11px] text-[var(--cp-text-muted)]">
                Compare This Week vs. Last Week or This Month vs. Last Month
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/60 p-1">
              {(
                [
                  { id: 'week', label: 'End of Week' },
                  { id: 'month', label: 'End of Month' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setComparisonMode(opt.id);
                    setReport(null);
                  }}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    comparisonMode === opt.id
                      ? 'bg-[var(--cp-surface)] text-[var(--cp-text)] shadow-xs'
                      : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={isGeneratingReport}
              onClick={handleGenerateReport}
              className={`inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60 ${
                isGeneratingReport ? 'cp-ai-shimmer' : ''
              }`}
            >
              <Award className="h-3.5 w-3.5" />
              <span>
                {isGeneratingReport
                  ? 'Building Report...'
                  : `Generate ${comparisonMode === 'week' ? 'Weekly' : 'Monthly'} Report`}
              </span>
            </button>
          </div>
        </div>

        {/* Period Comparison Grid */}
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="grid gap-3 sm:grid-cols-2 lg:col-span-5">
            <div className="rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/50 p-3.5">
              <p className="text-[11px] text-[var(--cp-text-muted)]">Productivity Delta</p>
              <div className="mt-1 flex items-center gap-1.5 font-mono text-lg font-bold text-emerald-400">
                {periodComparison.productivityDeltaPct >= 0 ? (
                  <TrendingUp className="h-4 w-4" />
                ) : (
                  <TrendingDown className="h-4 w-4 text-rose-400" />
                )}
                <span>
                  {periodComparison.productivityDeltaPct >= 0
                    ? `+${periodComparison.productivityDeltaPct}%`
                    : `${periodComparison.productivityDeltaPct}%`}
                </span>
              </div>
              <p className="text-[11px] text-[var(--cp-text-subtle)]">
                {periodComparison.current.productivityPct}% vs {periodComparison.previous.productivityPct}% prev
              </p>
            </div>

            <div className="rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/50 p-3.5">
              <p className="text-[11px] text-[var(--cp-text-muted)]">Waste Delta</p>
              <p className="mt-1 font-mono text-lg font-bold text-rose-400">
                {periodComparison.wasteDeltaPct >= 0
                  ? `+${periodComparison.wasteDeltaPct}%`
                  : `${periodComparison.wasteDeltaPct}%`}
              </p>
              <p className="text-[11px] text-[var(--cp-text-subtle)]">
                {periodComparison.current.wastePct}% vs {periodComparison.previous.wastePct}% prev
              </p>
            </div>

            <div className="rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/50 p-3.5">
              <p className="text-[11px] text-[var(--cp-text-muted)]">Longest Focus Delta</p>
              <p className="mt-1 font-mono text-lg font-bold text-sky-400">
                {periodComparison.longestSessionDeltaMinutes >= 0
                  ? `+${periodComparison.longestSessionDeltaMinutes}m`
                  : `${periodComparison.longestSessionDeltaMinutes}m`}
              </p>
              <p className="text-[11px] text-[var(--cp-text-subtle)]">
                {periodComparison.current.avgLongestSessionMinutes}m vs {periodComparison.previous.avgLongestSessionMinutes}m
              </p>
            </div>

            <div className="rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/50 p-3.5">
              <p className="text-[11px] text-[var(--cp-text-muted)]">Idle Time Delta</p>
              <p className="mt-1 font-mono text-lg font-bold text-[var(--cp-text)]">
                {periodComparison.idleDeltaMinutes >= 0
                  ? `+${periodComparison.idleDeltaMinutes}m`
                  : `${periodComparison.idleDeltaMinutes}m`}
              </p>
              <p className="text-[11px] text-[var(--cp-text-subtle)]">
                {periodComparison.current.avgIdleMinutes}m vs {periodComparison.previous.avgIdleMinutes}m/day
              </p>
            </div>
          </div>

          <div className="h-52 lg:col-span-7">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                <XAxis dataKey="category" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--cp-surface)',
                    borderColor: 'var(--cp-border)',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: 'var(--cp-text)',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar name={periodComparison.current.label} dataKey="Current" fill="#10B981" radius={[4, 4, 0, 0]} />
                <Bar name={periodComparison.previous.label} dataKey="Previous" fill="#64748B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Generated Performance Report Card */}
        {report && (
          <div className="space-y-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500 text-sm font-bold text-slate-950">
                  {report.grade}
                </span>
                <div>
                  <p className="text-sm font-semibold text-[var(--cp-text)]">{report.headline}</p>
                  <p className="text-[11px] text-[var(--cp-text-muted)]">{report.trendSummary}</p>
                </div>
              </div>
              <span className="rounded-full border border-[var(--cp-border)] bg-[var(--cp-surface)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--cp-text-muted)]">
                {report.sourceLabel}
              </span>
            </div>

            <ul className="space-y-1.5 border-t border-emerald-500/20 pt-2.5">
              {report.recommendations.map((rec, i) => (
                <li key={i} className="flex items-start gap-2 text-[var(--cp-text)]">
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Weekday x Hour Heatmap & Recurring Routines */}
      <WeekdayHourHeatmap
        hourlyMetrics={hourlyMetrics}
        liveEntries={liveEntries}
        signatures={signatures}
        contextFilter={contextFilter}
      />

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
              {summaries.length === 0
                ? 'No completed past-day rollups archived yet'
                : `No archived days match #${contextFilter}`}
            </p>
            <p className="mt-1 text-xs text-[var(--cp-text-muted)]">
              Activities logged today stay on Live 24h Pulse until after 12:00 AM midnight. Or open
              Backup &amp; AI → Load Demo Data to explore 14 days of historical analytics right now.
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
