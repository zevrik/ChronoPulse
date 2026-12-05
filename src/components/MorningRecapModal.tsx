import { Archive, CheckCircle2, Sparkles, Sun, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CATEGORY_META, type DailySummary } from '../types/chrono';
import { AnimatedNumber } from './AnimatedNumber';

interface MorningRecapModalProps {
  summary: DailySummary | null;
  onClose: () => void;
  onViewArchive: () => void;
}

function formatDuration(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hrs}h ${mins}m`;
}

export function MorningRecapModal({
  summary,
  onClose,
  onViewArchive,
}: MorningRecapModalProps) {
  const necPct = summary?.necessaryPct ?? 0;
  const necMins = summary?.necessaryMinutes ?? 0;

  return (
    <AnimatePresence>
      {summary && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Yesterday's Time Breakdown"
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            className="w-full max-w-xl overflow-hidden rounded-3xl border border-[var(--cp-border)] bg-[var(--cp-surface)] shadow-2xl"
          >
            <div className="relative border-b border-[var(--cp-border)] bg-gradient-to-br from-emerald-500/10 via-sky-500/5 to-transparent p-6">
              <button
                type="button"
                onClick={onClose}
                aria-label="Close morning recap"
                className="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--cp-border)] bg-[var(--cp-surface)] text-[var(--cp-text-muted)] transition hover:text-[var(--cp-text)]"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                  <Sun className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold tracking-wider text-emerald-400 uppercase">
                      Post-12:00 AM Auto-Rollup
                    </span>
                    <Sparkles className="h-3.5 w-3.5 text-violet-400" />
                  </div>
                  <h2 className="text-lg font-semibold text-[var(--cp-text)]">
                    Yesterday&apos;s Time Breakdown ({summary.dateKey})
                  </h2>
                </div>
              </div>
              <p className="mt-2 text-xs text-[var(--cp-text-muted)]">
                Committed permanently to your Past Days Archive ({formatDuration(summary.totalLoggedMinutes)}{' '}
                logged). Individual task details drop off automatically after 24 hours.
              </p>
            </div>

            <div className="space-y-5 p-6">
              {/* 100% Stacked Bar */}
              <div className="space-y-2">
                <div className="flex h-4 w-full overflow-hidden rounded-full bg-[var(--cp-border)]">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${summary.productivityPct}%` }}
                    transition={{ duration: 0.6 }}
                    style={{ backgroundColor: CATEGORY_META.PRODUCTIVITY.hex }}
                  />
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${necPct}%` }}
                    transition={{ duration: 0.6, delay: 0.05 }}
                    style={{ backgroundColor: CATEGORY_META.NECESSARY.hex }}
                  />
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${summary.funPct}%` }}
                    transition={{ duration: 0.6, delay: 0.1 }}
                    style={{ backgroundColor: CATEGORY_META.FUN.hex }}
                  />
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${summary.wastePct}%` }}
                    transition={{ duration: 0.6, delay: 0.15 }}
                    style={{ backgroundColor: CATEGORY_META.WASTE.hex }}
                  />
                </div>
              </div>

              {/* Four Category Cards */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-3.5">
                  <p className="text-[11px] font-medium text-[var(--cp-text-muted)]">
                    Productivity
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold text-emerald-400">
                    <AnimatedNumber value={summary.productivityPct} suffix="%" />
                  </p>
                  <p className="font-mono text-xs text-[var(--cp-text-subtle)]">
                    {formatDuration(summary.productivityMinutes)}
                  </p>
                </div>

                <div className="rounded-2xl border border-sky-500/25 bg-sky-500/5 p-3.5">
                  <p className="text-[11px] font-medium text-[var(--cp-text-muted)]">
                    Necessary
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold text-sky-400">
                    <AnimatedNumber value={necPct} suffix="%" />
                  </p>
                  <p className="font-mono text-xs text-[var(--cp-text-subtle)]">
                    {formatDuration(necMins)}
                  </p>
                </div>

                <div className="rounded-2xl border border-violet-500/25 bg-violet-500/5 p-3.5">
                  <p className="text-[11px] font-medium text-[var(--cp-text-muted)]">Fun</p>
                  <p className="mt-1 font-mono text-xl font-bold text-violet-400">
                    <AnimatedNumber value={summary.funPct} suffix="%" />
                  </p>
                  <p className="font-mono text-xs text-[var(--cp-text-subtle)]">
                    {formatDuration(summary.funMinutes)}
                  </p>
                </div>

                <div className="rounded-2xl border border-rose-500/25 bg-rose-500/5 p-3.5">
                  <p className="text-[11px] font-medium text-[var(--cp-text-muted)]">Waste</p>
                  <p className="mt-1 font-mono text-xl font-bold text-rose-400">
                    <AnimatedNumber value={summary.wastePct} suffix="%" />
                  </p>
                  <p className="font-mono text-xs text-[var(--cp-text-subtle)]">
                    {formatDuration(summary.wasteMinutes)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onViewArchive();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)] px-4 py-2 text-xs font-medium text-[var(--cp-text)] transition hover:border-violet-500/40"
                >
                  <Archive className="h-3.5 w-3.5 text-violet-400" />
                  <span>View Past Days Archive</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Start Today&apos;s Pulse</span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
