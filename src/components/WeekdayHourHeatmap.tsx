import { Flame, Repeat } from 'lucide-react';
import {
  CATEGORY_META,
  CONTEXT_META,
  type ContextLabel,
  type HourlyMetricRecord,
  type RoutineSignatureRecord,
  type TimelineEntry,
} from '../types/chrono';
import {
  computeWeekdayHourHeatmap,
  detectRecurringRoutines,
  MONDAY_FIRST_WEEKDAYS,
} from '../utils/analyticsEngine';

interface WeekdayHourHeatmapProps {
  hourlyMetrics: HourlyMetricRecord[];
  liveEntries: TimelineEntry[];
  signatures: RoutineSignatureRecord[];
  contextFilter: ContextLabel | 'all';
}

const WEEKDAY_NAMES: Record<number, string> = {
  0: 'Sun',
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
};

const HOUR_TICKS = [0, 4, 8, 12, 16, 20];

function cellBackground(intensity: number): string {
  if (intensity <= 0) return 'rgba(100, 116, 139, 0.14)';
  if (intensity < 0.25) return 'rgba(16, 185, 129, 0.28)';
  if (intensity < 0.5) return 'rgba(16, 185, 129, 0.48)';
  if (intensity < 0.75) return 'rgba(16, 185, 129, 0.72)';
  return 'rgba(16, 185, 129, 0.95)';
}

export function WeekdayHourHeatmap({
  hourlyMetrics,
  liveEntries,
  signatures,
  contextFilter,
}: WeekdayHourHeatmapProps) {
  const { cells, peakSlot } = computeWeekdayHourHeatmap(
    hourlyMetrics,
    liveEntries,
    contextFilter
  );
  const routines = detectRecurringRoutines(signatures, liveEntries, contextFilter);

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* 7x24 Productivity Heatmap */}
      <section className="space-y-4 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-5 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-emerald-400" />
            <div>
              <h3 className="text-sm font-semibold text-[var(--cp-text)]">
                Productivity by Weekday &amp; Hour
              </h3>
              <p className="text-[11px] text-[var(--cp-text-muted)]">
                Hover any cell for focused minutes ({contextFilter === 'all' ? 'All Contexts' : CONTEXT_META[contextFilter].label})
              </p>
            </div>
          </div>
          {peakSlot && (
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-400">
              Peak: {peakSlot.weekdayLabel} {peakSlot.hourLabel}
            </span>
          )}
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="min-w-[460px] space-y-1">
            {/* Hour Axis Labels */}
            <div className="grid grid-cols-[36px_repeat(24,minmax(0,1fr))] gap-1 text-[10px] font-mono text-[var(--cp-text-subtle)]">
              <span />
              {Array.from({ length: 24 }, (_, hour) => (
                <span key={hour} className="text-center">
                  {HOUR_TICKS.includes(hour) ? `${hour}h` : ''}
                </span>
              ))}
            </div>

            {MONDAY_FIRST_WEEKDAYS.map((weekday) => {
              const rowCells = cells.filter((c) => c.weekday === weekday);
              return (
                <div
                  key={weekday}
                  className="grid grid-cols-[36px_repeat(24,minmax(0,1fr))] items-center gap-1"
                >
                  <span className="font-mono text-[11px] text-[var(--cp-text-muted)]">
                    {WEEKDAY_NAMES[weekday]}
                  </span>
                  {rowCells.map((cell) => (
                    <div
                      key={`${weekday}-${cell.hour}`}
                      title={`${WEEKDAY_NAMES[weekday]} ${String(cell.hour).padStart(2, '0')}:00 — ${cell.productivityMinutes}m productive (${cell.totalMinutes}m total)`}
                      className="h-5 rounded-[4px] border border-white/[0.04] transition-transform hover:scale-110"
                      style={{ backgroundColor: cellBackground(cell.intensity) }}
                    />
                  ))}
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-end gap-1.5 text-[10px] text-[var(--cp-text-subtle)]">
          <span>Less</span>
          {[0, 0.2, 0.4, 0.65, 0.9].map((level) => (
            <span
              key={level}
              className="h-3 w-3 rounded-[3px]"
              style={{ backgroundColor: cellBackground(level) }}
            />
          ))}
          <span>More focus</span>
        </div>
      </section>

      {/* Recurring Routine Patterns */}
      <section className="space-y-3 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-5 lg:col-span-5">
        <div className="flex items-center gap-2">
          <Repeat className="h-4 w-4 text-violet-400" />
          <div>
            <h3 className="text-sm font-semibold text-[var(--cp-text)]">
              Detected Recurring Routines
            </h3>
            <p className="text-[11px] text-[var(--cp-text-muted)]">
              Consistent time-of-day habits observed across days
            </p>
          </div>
        </div>

        {routines.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/40 px-4 py-8 text-center text-xs text-[var(--cp-text-muted)]">
            Log similar activities on 2+ days (or load Demo Data) to detect patterns like{' '}
            <em>&ldquo;Coding starts around 9:00 AM&rdquo;</em>.
          </div>
        ) : (
          <div className="space-y-2">
            {routines.map((routine) => {
              const catMeta = CATEGORY_META[routine.category];
              const ctxMeta = routine.contextLabel ? CONTEXT_META[routine.contextLabel] : null;
              return (
                <div
                  key={routine.key}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/55 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-[var(--cp-text)]">
                      {routine.statement}
                    </p>
                    <p className="font-mono text-[11px] text-[var(--cp-text-muted)]">
                      {routine.occurrences}x logged • avg {routine.avgDurationMinutes}m
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {ctxMeta && (
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                        style={{
                          backgroundColor: `${ctxMeta.hex}20`,
                          color: ctxMeta.hex,
                        }}
                      >
                        #{ctxMeta.label.toLowerCase()}
                      </span>
                    )}
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                      style={{
                        backgroundColor: `${catMeta.hex}20`,
                        color: catMeta.hex,
                      }}
                    >
                      {catMeta.shortLabel}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
