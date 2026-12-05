import { useState } from 'react';
import { format } from 'date-fns';
import { Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import {
  CATEGORY_META,
  CATEGORY_ORDER,
  UNLOGGED_HEX,
  type ActivityCategory,
  type CoachingGoal,
  type DailySummary,
  type RoutineSignatureRecord,
  type TimelineEntry,
} from '../types/chrono';
import {
  build24hProportionStrip,
  calculateFull24hWindowPercentages,
  computeLive24hTotals,
} from '../utils/timeBoundary';
import { AnimatedNumber } from './AnimatedNumber';
import { RoutineCoachCard } from './RoutineCoachCard';

type RingScope = 'logged' | 'full24h';
type BucketKey = ActivityCategory | 'UNLOGGED';

const RING_CIRCUMFERENCE = 2 * Math.PI * 46; // 289.0265

interface Live24hAnalyticsPanelProps {
  entries: TimelineEntry[];
  summaries: DailySummary[];
  goals?: CoachingGoal[];
  signatures?: RoutineSignatureRecord[];
  nowMs: number;
  apiKeys: string[];
  cloudModel: string;
}

function formatDurationShort(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function Live24hAnalyticsPanel({
  entries,
  summaries,
  goals,
  signatures,
  nowMs,
  apiKeys,
  cloudModel,
}: Live24hAnalyticsPanelProps) {
  const [scope, setScope] = useState<RingScope>('logged');
  const [hoveredBucket, setHoveredBucket] = useState<BucketKey | null>(null);

  const breakdown = computeLive24hTotals(entries, nowMs);
  const full24hPct = calculateFull24hWindowPercentages(
    breakdown.productivityMinutes,
    breakdown.funMinutes,
    breakdown.wasteMinutes,
    breakdown.unloggedMinutes,
    breakdown.necessaryMinutes
  );

  const strip = build24hProportionStrip(entries, nowMs);

  const minutesByCat: Record<ActivityCategory, number> = {
    PRODUCTIVITY: breakdown.productivityMinutes,
    NECESSARY: breakdown.necessaryMinutes,
    FUN: breakdown.funMinutes,
    WASTE: breakdown.wasteMinutes,
  };

  const loggedPctByCat: Record<ActivityCategory, number> = {
    PRODUCTIVITY: breakdown.productivityPct,
    NECESSARY: breakdown.necessaryPct,
    FUN: breakdown.funPct,
    WASTE: breakdown.wastePct,
  };

  const fullPctByCat: Record<ActivityCategory, number> = {
    PRODUCTIVITY: full24hPct.productivityPct,
    NECESSARY: full24hPct.necessaryPct,
    FUN: full24hPct.funPct,
    WASTE: full24hPct.wastePct,
  };

  const buckets: Array<{
    key: BucketKey;
    label: string;
    hex: string;
    minutes: number;
    pct: number;
  }> =
    scope === 'logged'
      ? CATEGORY_ORDER.map((cat) => ({
          key: cat,
          label: CATEGORY_META[cat].label,
          hex: CATEGORY_META[cat].hex,
          minutes: minutesByCat[cat],
          pct: loggedPctByCat[cat],
        }))
      : [
          ...CATEGORY_ORDER.map((cat) => ({
            key: cat,
            label: CATEGORY_META[cat].label,
            hex: CATEGORY_META[cat].hex,
            minutes: minutesByCat[cat],
            pct: fullPctByCat[cat],
          })),
          {
            key: 'UNLOGGED',
            label: 'Unlogged / Gap',
            hex: UNLOGGED_HEX,
            minutes: breakdown.unloggedMinutes,
            pct: full24hPct.unloggedPct,
          },
        ];

  let runningOffset = 0;
  const ringSegments = buckets.map((bucket) => {
    const length = (bucket.pct / 100) * RING_CIRCUMFERENCE;
    const seg = {
      ...bucket,
      length,
      offset: -runningOffset,
    };
    runningOffset += length;
    return seg;
  });

  const activeBucket = hoveredBucket
    ? buckets.find((b) => b.key === hoveredBucket) ?? null
    : null;

  return (
    <aside className="space-y-5 lg:col-span-5 xl:col-span-4">
      <section className="space-y-5 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-5">
        {/* Header + Logged vs Full 24h Window Toggle */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[var(--cp-text)]">
                24h Behavioral Balance
              </h2>
              <p className="text-xs text-[var(--cp-text-muted)]">
                {formatDurationShort(breakdown.totalLoggedMinutes)} logged •{' '}
                {formatDurationShort(breakdown.unloggedMinutes)} unlogged
              </p>
            </div>
            <Sparkles className="h-4 w-4 text-emerald-400" />
          </div>

          <div className="grid grid-cols-2 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/60 p-1">
            {(
              [
                { id: 'logged', label: 'Logged Time' },
                { id: 'full24h', label: 'Full 24h Window' },
              ] as const
            ).map((option) => {
              const isActive = scope === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setScope(option.id)}
                  className={`relative rounded-lg py-1.5 text-xs font-medium transition-colors ${
                    isActive
                      ? 'text-[var(--cp-text)]'
                      : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="chronopulse-ring-scope"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-lg border border-[var(--cp-border)] bg-[var(--cp-surface)] shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{option.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Animated SVG Radial Donut Ring */}
        <div className="flex items-center justify-center py-1">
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
              {(scope === 'full24h' || breakdown.totalLoggedMinutes > 0) &&
                ringSegments.map((seg) =>
                  seg.length > 0 ? (
                    <motion.circle
                      key={`${scope}-${seg.key}`}
                      cx="60"
                      cy="60"
                      r="46"
                      fill="none"
                      stroke={seg.hex}
                      strokeWidth={hoveredBucket === seg.key ? 14.5 : 12}
                      strokeDashoffset={seg.offset}
                      initial={false}
                      animate={{
                        strokeDasharray: `${seg.length} ${RING_CIRCUMFERENCE}`,
                        opacity: hoveredBucket && hoveredBucket !== seg.key ? 0.45 : 1,
                      }}
                      transition={{ type: 'spring', stiffness: 220, damping: 26 }}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredBucket(seg.key)}
                      onMouseLeave={() => setHoveredBucket(null)}
                    />
                  ) : null
                )}
            </svg>

            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
              {activeBucket ? (
                <>
                  <span
                    className="font-mono text-xl font-bold"
                    style={{ color: activeBucket.hex }}
                  >
                    {activeBucket.pct}%
                  </span>
                  <span className="text-[11px] font-medium text-[var(--cp-text)]">
                    {formatDurationShort(activeBucket.minutes)}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-xl font-bold tracking-tight text-[var(--cp-text)]">
                    {scope === 'logged'
                      ? formatDurationShort(breakdown.totalLoggedMinutes)
                      : '24h'}
                  </span>
                  <span className="text-[11px] font-medium text-[var(--cp-text-muted)]">
                    {scope === 'logged' ? 'Logged Total' : 'Full Window'}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* 24-Hour Proportion Strip */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-[var(--cp-text-subtle)]">
            <span className="font-mono">{format(new Date(breakdown.windowStartMs), 'HH:mm')}</span>
            <span>24h Proportion Strip</span>
            <span className="font-mono">Now</span>
          </div>

          <div className="relative flex h-3.5 w-full overflow-hidden rounded-full border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]">
            {strip.segments.map((seg) => {
              const color =
                seg.category === 'UNLOGGED'
                  ? 'rgba(100, 116, 139, 0.25)'
                  : CATEGORY_META[seg.category].hex;
              const tooltip =
                seg.category === 'UNLOGGED'
                  ? `Unlogged: ${format(new Date(seg.startTimestamp), 'HH:mm')}–${format(new Date(seg.endTimestamp), 'HH:mm')}`
                  : `${seg.title ?? CATEGORY_META[seg.category].shortLabel} (${format(new Date(seg.startTimestamp), 'HH:mm')}–${format(new Date(seg.endTimestamp), 'HH:mm')})`;

              return (
                <div
                  key={seg.id}
                  title={tooltip}
                  style={{
                    width: `${Math.max(0.4, seg.widthPct)}%`,
                    backgroundColor: color,
                  }}
                  className="h-full transition-opacity hover:opacity-80"
                />
              );
            })}

            {strip.midnightOffsetPct !== null && (
              <div
                title="12:00 AM Midnight"
                style={{ left: `${strip.midnightOffsetPct}%` }}
                className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white/80"
              />
            )}
          </div>
        </div>

        {/* Category Breakdown List */}
        <div className="space-y-2">
          {buckets.map((bucket) => (
            <div
              key={bucket.key}
              onMouseEnter={() => setHoveredBucket(bucket.key)}
              onMouseLeave={() => setHoveredBucket(null)}
              className={`flex cursor-default items-center justify-between rounded-xl border px-3 py-2 transition ${
                hoveredBucket === bucket.key
                  ? 'border-slate-500/50 bg-[var(--cp-surface-elevated)]'
                  : 'border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/50'
              }`}
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: bucket.hex }}
                />
                <span className="text-xs font-medium text-[var(--cp-text)]">{bucket.label}</span>
              </div>
              <span className="font-mono text-xs font-semibold text-[var(--cp-text-muted)]">
                <AnimatedNumber value={bucket.pct} suffix="%" /> ({formatDurationShort(bucket.minutes)})
              </span>
            </div>
          ))}
        </div>
      </section>

      <RoutineCoachCard
        entries={entries}
        summaries={summaries}
        goals={goals}
        signatures={signatures}
        nowMs={nowMs}
        apiKeys={apiKeys}
        cloudModel={cloudModel}
      />
    </aside>
  );
}
