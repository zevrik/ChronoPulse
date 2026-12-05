import { useEffect, useState } from 'react';
import { format, subHours } from 'date-fns';
import {
  Clock,
  Layers,
  MoonStar,
  Plus,
  Sparkles,
} from 'lucide-react';
import { motion } from 'motion/react';
import { CATEGORY_META, UNLOGGED_HEX, type ActivityCategory } from '../types/chrono';

const CATEGORY_ORDER: ActivityCategory[] = ['PRODUCTIVITY', 'FUN', 'WASTE'];

const PREVIEW_PERCENTAGES: Record<ActivityCategory, number> = {
  PRODUCTIVITY: 62,
  FUN: 24,
  WASTE: 14,
};

export function LivePulseView() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const windowStart = subHours(now, 24);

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
              Active Rolling 24-Hour Window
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
            <span
              className="h-2.5 w-2.5 rounded-full"
              style={{ backgroundColor: UNLOGGED_HEX }}
            />
            <span>Unlogged</span>
          </span>
        </div>
      </div>

      {/* Main Two-Column SaaS Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Composer Shell + Continuous Rolling Timeline Rail */}
        <div className="space-y-5 lg:col-span-7 xl:col-span-8">
          {/* Date + Time Activity Composer Shell */}
          <section className="rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--cp-text)]">
                Log Activity to Rolling 24h Rail
              </h2>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-400">
                Phase 1 Shell • Interactive in Phase 3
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

          {/* Continuous 24h Vertical Timeline Shell */}
          <section className="rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-emerald-400" />
                <h2 className="text-sm font-semibold text-[var(--cp-text)]">
                  Continuous 24-Hour Timeline
                </h2>
              </div>
              <span className="font-mono text-xs text-[var(--cp-text-subtle)]">
                Auto-expires at 24h + 1m
              </span>
            </div>

            <div className="relative space-y-4 pl-6 before:absolute before:top-2 before:bottom-2 before:left-2.5 before:w-px before:bg-[var(--cp-border)]">
              {/* Now Marker */}
              <div className="relative flex items-center justify-between rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3.5 py-2.5">
                <span className="absolute -left-[19px] h-2.5 w-2.5 rounded-full bg-emerald-400 ring-4 ring-[var(--cp-surface)]" />
                <span className="text-xs font-medium text-emerald-400">
                  Live Edge • {format(now, 'HH:mm')}
                </span>
                <span className="text-xs text-[var(--cp-text-muted)]">
                  Ready for IndexedDB entries in Phase 2 &amp; 3
                </span>
              </div>

              {/* 12:00 AM Midnight Divider Preview */}
              <div className="relative flex items-center gap-2 py-1">
                <span className="absolute -left-[18px] h-2 w-2 rounded-full bg-slate-500 ring-4 ring-[var(--cp-surface)]" />
                <MoonStar className="h-3.5 w-3.5 text-violet-400" />
                <span className="font-mono text-[11px] font-medium tracking-wider text-violet-400 uppercase">
                  12:00 AM Midnight Divider
                </span>
                <div className="h-px flex-1 border-t border-dashed border-violet-500/35" />
              </div>

              {/* 24h Boundary Marker */}
              <div className="relative flex items-center justify-between rounded-xl border border-dashed border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/40 px-3.5 py-2.5">
                <span className="absolute -left-[18px] h-2 w-2 rounded-full bg-slate-500 ring-4 ring-[var(--cp-surface)]" />
                <span className="font-mono text-xs text-[var(--cp-text-muted)]">
                  Rolling Cutoff • {format(windowStart, 'MMM d, HH:mm')}
                </span>
                <span className="text-xs text-[var(--cp-text-subtle)]">
                  Older entries roll into Past Days Archive
                </span>
              </div>
            </div>
          </section>
        </div>

        {/* Right: Live 24h Pulse Ring & Proportion Strip */}
        <aside className="space-y-5 lg:col-span-5 xl:col-span-4">
          <section className="rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-5">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[var(--cp-text)]">
                  24h Behavioral Balance
                </h2>
                <p className="text-xs text-[var(--cp-text-muted)]">
                  Semantic preview • Live ring connects in Phase 5
                </p>
              </div>
              <Sparkles className="h-4 w-4 text-emerald-400" />
            </div>

            {/* Clean SVG Donut Gauge Shell */}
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
                  {/* Productivity 62% */}
                  <circle
                    cx="60"
                    cy="60"
                    r="46"
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="12"
                    strokeDasharray="179.2 289.03"
                    strokeDashoffset="0"
                    strokeLinecap="butt"
                  />
                  {/* Fun 24% */}
                  <circle
                    cx="60"
                    cy="60"
                    r="46"
                    fill="none"
                    stroke="#8B5CF6"
                    strokeWidth="12"
                    strokeDasharray="69.37 289.03"
                    strokeDashoffset="-179.2"
                  />
                  {/* Waste 14% */}
                  <circle
                    cx="60"
                    cy="60"
                    r="46"
                    fill="none"
                    stroke="#F43F5E"
                    strokeWidth="12"
                    strokeDasharray="40.46 289.03"
                    strokeDashoffset="-248.57"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-2xl font-bold tracking-tight text-[var(--cp-text)]">
                    24h
                  </span>
                  <span className="text-[11px] font-medium text-[var(--cp-text-muted)]">
                    Pulse Shell
                  </span>
                </div>
              </div>
            </div>

            {/* Category Breakdown List */}
            <div className="space-y-2.5">
              {CATEGORY_ORDER.map((cat) => {
                const meta = CATEGORY_META[cat];
                const pct = PREVIEW_PERCENTAGES[cat];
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
                      {pct}%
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
