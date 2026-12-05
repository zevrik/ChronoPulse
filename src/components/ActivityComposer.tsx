import { useEffect, useMemo, useRef, useState } from 'react';
import { format, subDays } from 'date-fns';
import {
  AlertTriangle,
  MoonStar,
  Plus,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { ThemeDatePicker } from './ThemeDatePicker';
import { ThemeTimePicker } from './ThemeTimePicker';
import {
  CATEGORY_META,
  CATEGORY_ORDER,
  CONTEXT_LABELS,
  CONTEXT_META,
  type ActivityCategory,
  type ContextLabel,
  type TimelineEntry,
} from '../types/chrono';
import { inferContextLabel } from '../utils/analyticsEngine';
import { ROLLING_WINDOW_MS, toDateKey } from '../utils/timeBoundary';
import {
  findOverlappingEntries,
  hhmmToMinutes,
  minutesToHHmm,
  parseTimeRangeExpression,
  resolveComposerTimestamps,
} from '../utils/timelineEngine';

export interface GapPrefillRequest {
  startTimestamp: number;
  endTimestamp: number;
  requestId: number;
}

interface ActivityComposerProps {
  nowMs: number;
  existingEntries: TimelineEntry[];
  prefillRange: GapPrefillRequest | null;
  onSubmitEntry: (input: {
    startTimestamp: number;
    endTimestamp: number;
    title: string;
    manualCategory: ActivityCategory | 'AUTO';
    contextLabel: ContextLabel | null;
  }) => Promise<void>;
}

export function ActivityComposer({
  nowMs,
  existingEntries,
  prefillRange,
  onSubmitEntry,
}: ActivityComposerProps) {
  const todayKey = toDateKey(nowMs);
  const yesterdayKey = toDateKey(subDays(new Date(nowMs), 1).getTime());

  const [dateKey, setDateKey] = useState(todayKey);
  const [startHHmm, setStartHHmm] = useState(() =>
    format(new Date(nowMs - 30 * 60_000), 'HH:mm')
  );
  const [endHHmm, setEndHHmm] = useState(() => format(new Date(nowMs), 'HH:mm'));
  const [naturalRange, setNaturalRange] = useState('');
  const [showNaturalInput, setShowNaturalInput] = useState(false);
  const [title, setTitle] = useState('');
  const [manualCategory, setManualCategory] = useState<ActivityCategory | 'AUTO'>('AUTO');
  const [contextChoice, setContextChoice] = useState<ContextLabel | 'AUTO' | 'NONE'>('AUTO');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const titleInputRef = useRef<HTMLInputElement | null>(null);

  // Global `/` shortcut to jump directly into the activity composer input
  useEffect(() => {
    const handleGlobalKey = (event: KeyboardEvent) => {
      if (event.key !== '/') return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return;
      event.preventDefault();
      titleInputRef.current?.focus();
    };
    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  // Sync prefill from "Log gap" quick-add trigger
  useEffect(() => {
    if (!prefillRange) return;
    const startDate = new Date(prefillRange.startTimestamp);
    const endDate = new Date(prefillRange.endTimestamp);
    setDateKey(toDateKey(prefillRange.startTimestamp));
    setStartHHmm(format(startDate, 'HH:mm'));
    setEndHHmm(format(endDate, 'HH:mm'));
    setErrorText(null);
    titleInputRef.current?.focus();
  }, [prefillRange]);

  const resolvedRange = useMemo(
    () => resolveComposerTimestamps(dateKey, startHHmm, endHHmm),
    [dateKey, startHHmm, endHHmm]
  );

  const overlaps = useMemo(() => {
    if (!resolvedRange) return [];
    return findOverlappingEntries(
      resolvedRange.startTimestamp,
      resolvedRange.endTimestamp,
      existingEntries
    );
  }, [resolvedRange, existingEntries]);

  const isOlderThan24h = Boolean(
    resolvedRange && resolvedRange.endTimestamp < nowMs - ROLLING_WINDOW_MS
  );

  const isFutureRange = Boolean(
    resolvedRange && resolvedRange.endTimestamp > nowMs + 5 * 60_000
  );

  const durationLabel = useMemo(() => {
    if (!resolvedRange) return null;
    const mins = Math.round((resolvedRange.endTimestamp - resolvedRange.startTimestamp) / 60_000);
    if (mins <= 0) return null;
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    if (hrs === 0) return `${rem}m`;
    if (rem === 0) return `${hrs}h`;
    return `${hrs}h ${rem}m`;
  }, [resolvedRange]);

  const applyDurationChip = (addMinutes: number) => {
    const startMins = hhmmToMinutes(startHHmm);
    if (startMins === null) return;
    setEndHHmm(minutesToHHmm(startMins + addMinutes));
    setErrorText(null);
  };

  const applyEndNow = () => {
    const nowDate = new Date(nowMs);
    setDateKey(todayKey);
    setEndHHmm(format(nowDate, 'HH:mm'));
    setErrorText(null);
  };

  const applyNaturalRange = () => {
    const parsed = parseTimeRangeExpression(naturalRange);
    if (!parsed) {
      setErrorText('Try a range like "2:00 PM - 3:30 PM" or "23:00 - 01:15".');
      return;
    }
    setStartHHmm(minutesToHHmm(parsed.startMinutes));
    setEndHHmm(minutesToHHmm(parsed.endMinutes));
    setShowNaturalInput(false);
    setNaturalRange('');
    setErrorText(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorText('Enter an activity description before logging.');
      titleInputRef.current?.focus();
      return;
    }
    if (!resolvedRange) {
      setErrorText('Please choose a valid start and end time.');
      return;
    }

    setIsSubmitting(true);
    setErrorText(null);
    try {
      const resolvedContext =
        contextChoice === 'NONE'
          ? null
          : contextChoice === 'AUTO'
            ? inferContextLabel(trimmedTitle)
            : contextChoice;

      await onSubmitEntry({
        startTimestamp: resolvedRange.startTimestamp,
        endTimestamp: resolvedRange.endTimestamp,
        title: trimmedTitle,
        manualCategory,
        contextLabel: resolvedContext,
      });

      // Advance start time to the just-logged end time for seamless sequential logging
      setTitle('');
      setManualCategory('AUTO');
      setContextChoice('AUTO');
      setStartHHmm(endHHmm);
      setEndHHmm(format(new Date(Date.now()), 'HH:mm'));
      if (resolvedRange.crossesMidnight) {
        setDateKey(toDateKey(resolvedRange.endTimestamp));
      }
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : 'Failed to log activity.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-4 sm:p-5">
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {/* Top Row: Title + Quick Date Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-[var(--cp-text)]">
              Log Activity to Rolling 24h Rail
            </h2>
            {durationLabel && (
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-400">
                {durationLabel}
              </span>
            )}
            {isSubmitting && (
              <span className="cp-ai-shimmer inline-flex items-center gap-1 rounded-full border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                <Sparkles className="h-3 w-3" />
                <span>AI Classifying...</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDateKey(todayKey)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                dateKey === todayKey
                  ? 'bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30'
                  : 'border border-[var(--cp-border)] text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setDateKey(yesterdayKey)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                dateKey === yesterdayKey
                  ? 'bg-violet-500/15 text-violet-400 ring-1 ring-violet-500/30'
                  : 'border border-[var(--cp-border)] text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
              }`}
            >
              Yesterday
            </button>
            <ThemeDatePicker
              value={dateKey}
              maxDateKey={todayKey}
              onChange={(nextDateKey) => {
                setDateKey(nextDateKey);
                setErrorText(null);
              }}
            />
          </div>
        </div>

        {/* Time & Activity Inputs */}
        <div className="grid gap-2.5 sm:grid-cols-12">
          {/* Start & End Time */}
          <div className="flex items-center gap-1.5 sm:col-span-5">
            <ThemeTimePicker
              ariaLabel="Start time"
              value={startHHmm}
              onChange={(nextHHmm) => {
                setStartHHmm(nextHHmm);
                setErrorText(null);
              }}
            />
            <span className="text-xs text-[var(--cp-text-subtle)]">→</span>
            <ThemeTimePicker
              ariaLabel="End time"
              showIcon={false}
              value={endHHmm}
              onChange={(nextHHmm) => {
                setEndHHmm(nextHHmm);
                setErrorText(null);
              }}
              onQuickNow={applyEndNow}
            />
          </div>

          {/* Activity Description + Submit */}
          <div className="flex gap-2 sm:col-span-7">
            <input
              ref={titleInputRef}
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (errorText) setErrorText(null);
              }}
              placeholder='What did you do? Press "/" to focus, Enter to log'
              className="flex-1 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/80 px-3 py-2 text-xs text-[var(--cp-text)] placeholder:text-[var(--cp-text-subtle)] focus:border-emerald-500/60 focus:outline-none sm:text-sm"
            />
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>Log</span>
            </button>
          </div>
        </div>

        {/* Quick Chips, Natural Range Parser & Category Selector */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {[15, 30, 60].map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => applyDurationChip(mins)}
                className="rounded-lg border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/60 px-2 py-1 font-mono text-[11px] font-medium text-[var(--cp-text-muted)] transition hover:border-emerald-500/40 hover:text-[var(--cp-text)]"
              >
                +{mins === 60 ? '1h' : `${mins}m`}
              </button>
            ))}
            <button
              type="button"
              onClick={applyEndNow}
              className="rounded-lg border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/60 px-2 py-1 font-mono text-[11px] font-medium text-emerald-400 transition hover:border-emerald-500/40"
            >
              End = Now
            </button>
            <button
              type="button"
              onClick={() => setShowNaturalInput((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/60 px-2 py-1 text-[11px] font-medium text-[var(--cp-text-muted)] transition hover:border-violet-500/40 hover:text-[var(--cp-text)]"
            >
              <Wand2 className="h-3 w-3 text-violet-400" />
              <span>Type Range</span>
            </button>

            {resolvedRange?.crossesMidnight && (
              <span className="inline-flex items-center gap-1 rounded-lg border border-violet-500/30 bg-violet-500/10 px-2 py-1 text-[11px] font-medium text-violet-400">
                <MoonStar className="h-3 w-3" />
                <span>Crosses 12:00 AM (+1d)</span>
              </span>
            )}
          </div>

          {/* Category Mode Pills */}
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setManualCategory('AUTO')}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                manualCategory === 'AUTO'
                  ? 'bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30'
                  : 'border border-[var(--cp-border)] text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span>Auto</span>
            </button>
            {CATEGORY_ORDER.map((cat) => {
              const meta = CATEGORY_META[cat];
              const isSelected = manualCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setManualCategory(cat)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                    isSelected
                      ? 'text-[var(--cp-text)] ring-1'
                      : 'border border-[var(--cp-border)] text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                  }`}
                  style={
                    isSelected
                      ? {
                          backgroundColor: `${meta.hex}22`,
                          borderColor: meta.hex,
                          color: meta.hex,
                        }
                      : undefined
                  }
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: meta.hex }}
                  />
                  <span>{meta.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional Context Tag Row */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--cp-border)]/70 pt-2">
          <span className="text-[11px] font-medium text-[var(--cp-text-subtle)]">
            Context (optional):
          </span>
          {(
            [
              { id: 'AUTO', label: 'Auto-tag' },
              { id: 'NONE', label: 'None' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setContextChoice(item.id)}
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                contextChoice === item.id
                  ? 'bg-[var(--cp-surface-elevated)] text-[var(--cp-text)] ring-1 ring-[var(--cp-border)]'
                  : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
              }`}
            >
              {item.label}
            </button>
          ))}
          {CONTEXT_LABELS.map((ctx) => {
            const meta = CONTEXT_META[ctx];
            const active = contextChoice === ctx;
            return (
              <button
                key={ctx}
                type="button"
                onClick={() => setContextChoice(ctx)}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                  active ? 'ring-1' : 'border border-[var(--cp-border)] text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                }`}
                style={
                  active
                    ? {
                        backgroundColor: `${meta.hex}20`,
                        color: meta.hex,
                        borderColor: meta.hex,
                      }
                    : undefined
                }
              >
                #{meta.label.toLowerCase()}
              </button>
            );
          })}
        </div>

        {/* Natural Range Input Bar */}
        {showNaturalInput && (
          <div className="flex items-center gap-2 rounded-xl border border-violet-500/30 bg-violet-500/5 p-2.5">
            <input
              type="text"
              value={naturalRange}
              onChange={(e) => setNaturalRange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  applyNaturalRange();
                }
              }}
              placeholder='Type e.g. "2:00 PM - 3:30 PM" or "11:30pm to 1:15am"'
              className="flex-1 rounded-lg border border-[var(--cp-border)] bg-[var(--cp-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--cp-text)] focus:border-violet-500/60 focus:outline-none"
            />
            <button
              type="button"
              onClick={applyNaturalRange}
              className="rounded-lg bg-violet-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-400"
            >
              Apply
            </button>
          </div>
        )}

        {/* Warnings & Validation Messages */}
        {errorText && (
          <p className="flex items-center gap-1.5 text-xs text-rose-400">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>{errorText}</span>
          </p>
        )}

        {overlaps.length > 0 && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>
              Overlaps with{' '}
              <strong>
                {overlaps.map((o) => `"${o.title}"`).join(', ')}
              </strong>{' '}
              ({format(new Date(overlaps[0].startTimestamp), 'HH:mm')}–
              {format(new Date(overlaps[0].endTimestamp), 'HH:mm')}). You can adjust times or log
              anyway.
            </span>
          </div>
        )}

        {isOlderThan24h && (
          <p className="text-xs text-amber-400">
            Note: This time range ended more than 24 hours ago—it will be committed straight to
            Past Days Archive rather than the live 24h rail.
          </p>
        )}

        {isFutureRange && (
          <p className="text-xs text-amber-400">
            Note: End time is ahead of current time.
          </p>
        )}
      </form>
    </section>
  );
}
