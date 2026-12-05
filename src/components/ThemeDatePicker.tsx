import { useEffect, useRef, useState } from 'react';
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isAfter,
  isSameDay,
  isSameMonth,
  parseISO,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
} from 'date-fns';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

interface ThemeDatePickerProps {
  value: string; // YYYY-MM-DD
  maxDateKey: string; // YYYY-MM-DD
  onChange: (nextDateKey: string) => void;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export function ThemeDatePicker({ value, maxDateKey, onChange }: ThemeDatePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const selectedDate = parseISO(value);
  const maxDate = startOfDay(parseISO(maxDateKey));
  const [viewMonth, setViewMonth] = useState(() => startOfMonth(selectedDate));
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setViewMonth(startOfMonth(parseISO(value)));
  }, [value]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  const monthStart = startOfMonth(viewMonth);
  const calendarDays = eachDayOfInterval({
    start: startOfWeek(monthStart),
    end: endOfWeek(endOfMonth(monthStart)),
  });

  const todayDate = maxDate;
  const yesterdayDate = subDays(todayDate, 1);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label="Activity date"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs transition ${
          isOpen
            ? 'border-emerald-500/60 bg-[var(--cp-surface-elevated)] text-[var(--cp-text)] ring-1 ring-emerald-500/30'
            : 'border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/80 text-[var(--cp-text)] hover:border-emerald-500/40'
        }`}
      >
        <Calendar className="h-3.5 w-3.5 text-emerald-400" />
        <span>{format(selectedDate, 'MMM d, yyyy')}</span>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.97 }}
            transition={{ duration: 0.14 }}
            className="absolute right-0 z-40 mt-2 w-64 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-3 shadow-2xl ring-1 ring-black/15"
          >
            {/* Month Header */}
            <div className="mb-2.5 flex items-center justify-between">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => setViewMonth((m) => subMonths(m, 1))}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/60 text-[var(--cp-text-muted)] transition hover:border-emerald-500/40 hover:text-[var(--cp-text)]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="text-xs font-semibold text-[var(--cp-text)]">
                {format(viewMonth, 'MMMM yyyy')}
              </span>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => setViewMonth((m) => addMonths(m, 1))}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/60 text-[var(--cp-text-muted)] transition hover:border-emerald-500/40 hover:text-[var(--cp-text)]"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Weekday Header */}
            <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-medium text-[var(--cp-text-subtle)]">
              {WEEKDAYS.map((day) => (
                <span key={day} className="py-1">
                  {day}
                </span>
              ))}
            </div>

            {/* Day Grid */}
            <div className="grid grid-cols-7 gap-0.5">
              {calendarDays.map((day) => {
                const dayKey = format(day, 'yyyy-MM-dd');
                const isDisabled = isAfter(startOfDay(day), maxDate);
                const isSelected = isSameDay(day, selectedDate);
                const isToday = isSameDay(day, todayDate);
                const inMonth = isSameMonth(day, viewMonth);

                return (
                  <button
                    key={dayKey}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => {
                      onChange(dayKey);
                      setIsOpen(false);
                    }}
                    className={`flex h-7 w-full items-center justify-center rounded-lg font-mono text-[11px] transition ${
                      isSelected
                        ? 'bg-emerald-500 font-semibold text-slate-950 shadow-xs'
                        : isDisabled
                          ? 'cursor-not-allowed text-[var(--cp-text-subtle)] opacity-35'
                          : isToday
                            ? 'border border-emerald-500/40 bg-emerald-500/10 font-semibold text-emerald-400 hover:bg-emerald-500/20'
                            : inMonth
                              ? 'text-[var(--cp-text)] hover:bg-[var(--cp-surface-elevated)]'
                              : 'text-[var(--cp-text-subtle)] hover:bg-[var(--cp-surface-elevated)]'
                    }`}
                  >
                    {format(day, 'd')}
                  </button>
                );
              })}
            </div>

            {/* Footer Shortcuts */}
            <div className="mt-2.5 flex items-center justify-between border-t border-[var(--cp-border)] pt-2 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  onChange(format(yesterdayDate, 'yyyy-MM-dd'));
                  setIsOpen(false);
                }}
                className="rounded-md px-2 py-1 font-medium text-violet-400 transition hover:bg-violet-500/10"
              >
                Yesterday
              </button>
              <button
                type="button"
                onClick={() => {
                  onChange(maxDateKey);
                  setIsOpen(false);
                }}
                className="rounded-md px-2 py-1 font-medium text-emerald-400 transition hover:bg-emerald-500/10"
              >
                Today
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
