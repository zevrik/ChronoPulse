import { format, subHours } from 'date-fns';
import { Clock, Layers, MoonStar, Plus, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import {
  CATEGORY_META,
  UNLOGGED_HEX,
  type ActivityCategory,
  type TimelineEntry,
} from '../types/chrono';
import { computeLive24hTotals } from '../utils/timeBoundary';

const CATEGORY_ORDER: ActivityCategory[] = ['PRODUCTIVITY', 'FUN', 'WASTE'];
const RING_CIRCUMFERENCE = 2 * Math.PI * 46; // 289.0265

interface LivePulseViewProps {
  entries: TimelineEntry[];
  nowMs: number;
}

function formatDurationShort(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function LivePulseView({ entries, nowMs }: LivePulseViewProps) {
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
        {/* Left: Composer Shell + Continuous Rolling Timeline Rail */}
        <div className="space-y-5 lg:col-span-7 xl:col-span-8">
          <section className="rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--cp-text)]">
                Log Activity to Rolling 24h Rail
              </h2>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
                IndexedDB Ready • Composer in Phase 3
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-12">
              <div className="sm:col-span-3">
                <div className="rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/70 px-3 py-2 text-xs text-[var(--cp-text-muted)]">
                  Date: <span className="font-medium text-[var(--cp-text)]">Today</span>
                </div>
              </div>
              <div className="sm:col-span-4">
                <div className="rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/70 px-3 py-2 font-mono text-xs text-[var(--cp-text-muted)]">
                  {format(subHours(now, 1), 'HH:mm')} – {format(now, 'HH:mm')}
                </div>
              </div>
              <div className="flex gap-2 sm:col-span-5">
                <div className="flex-1 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/70 px-3 py-2 text-xs text-[var(--cp-text-subtle)]">
                  e.g. &quot;Build API endpoints&quot;
                </div>
                <button
                  type="button"
                  disabled
                  className="inline-flex cursor-not-allowed items-center gap-1 rounded-xl bg-emerald-500/20 px-3 py-2 text-xs font-semibold text-emerald-400 opacity-80"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Log</span>
                </button>
              </div>
            </div>
          </section>

          {/* Continuous 24h Vertical Timeline */}
          <section className="rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-[var(--cp-text)]">
                  Continuous 24-Hour Timeline
                </h2>
              </div>
              <span className="font-mono text-xs text-[var(--cp-text-subtle)]">
                WHERE endTimestamp &gt;= Now - 24h
              </span>
            </div>

            <div className="relative space-y-3 pl-6 before:absolute before:top-2 before:bottom-2 before:left-2.5 before:w-px before:bg-[var(--cp-border)]">
              <div className="relative flex items-center justify-between rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3.5 py-2.5">
                <span className="absolute -left-[19px] h-2.5 w-2.5 rounded-full bg-emerald-400 ring-4 ring-[var(--cp-surface)]" />
                <span className="text-xs font-medium text-emerald-400">
                  Live Edge • {format(now, 'HH:mm')}
                </span>
                <span className="text-xs text-[var(--cp-text-muted)]">
                  {entries.length === 0
                    ? 'No entries in the past 24h yet'
                    : `${entries.length} active entries`}
                </span>
              </div>

              {entries
                .slice()
                .reverse()
                .map((entry) => {
                  const meta = CATEGORY_META[entry.category];
                  return (
                    <div
                      key={entry.id}
                      className="relative flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/60 px-3.5 py-2.5"
                    >
                      <span
                        className="absolute -left-[18px] h-2 w-2 rounded-full ring-4 ring-[var(--cp-surface)]"
                        style={{ backgroundColor: meta.hex }}
                      />
                      <div>
                        <p className="text-xs font-medium text-[var(--cp-text)]">{entry.title}</p>
                        <p className="font-mono text-[11px] text-[var(--cp-text-muted)]">
                          {format(new Date(entry.startTimestamp), 'MMM d, HH:mm')} –{' '}
                          {format(new Date(entry.endTimestamp), 'HH:mm')} (
                          {formatDurationShort(entry.durationMinutes)})
                        </p>
                      </div>
                      <span
                        className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                        style={{
                          backgroundColor: `${meta.hex}20`,
                          color: meta.hex,
                        }}
                      >
                        {meta.shortLabel}
                      </span>
                    </div>
                  );
                })}

              <div className="relative flex items-center gap-2 py-1">
                <span className="absolute -left-[18px] h-2 w-2 rounded-full bg-slate-500 ring-4 ring-[var(--cp-surface)]" />
                <MoonStar className="h-3.5 w-3.5 text-violet-400" />
                <span className="font-mono text-[11px] font-medium tracking-wider text-violet-400 uppercase">
                  12:00 AM Midnight Divider
                </span>
                <div className="h-px flex-1 border-t border-dashed border-violet-500/35" />
              </div>

              <div className="relative flex items-center justify-between rounded-xl border border-dashed border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/40 px-3.5 py-2.5">
                <span className="absolute -left-[18px] h-2 w-2 rounded-full bg-slate-500 ring-4 ring-[var(--cp-surface)]" />
                <span className="font-mono text-xs text-[var(--cp-text-muted)]">
                  Rolling Cutoff • {format(windowStart, 'MMM d, HH:mm')}
                </span>
                <span className="text-xs text-[var(--cp-text-subtle)]">
                  Older entries drop off live view automatically
                </span>
              </div>
            </div>
          </section>
        </div>

        {/* Right: Live 24h Pulse Ring */}
        <aside className="space-y-5 lg:col-span-5 xl:col-span-4">
          <section className="rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[var(--cp-text)]">
                  24h Behavioral Balance
                </h2>
                <p className="text-xs text-[var(--cp-text-muted)]">
                  {breakdown.totalLoggedMinutes > 0
                    ? `${formatDurationShort(breakdown.totalLoggedMinutes)} logged • ${formatDurationShort(breakdown.unloggedMinutes)} unlogged`
                    : 'Live IndexedDB totals (0m logged)'}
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
