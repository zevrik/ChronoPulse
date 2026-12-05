import { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { hhmmToMinutes, minutesToHHmm } from '../utils/timelineEngine';

interface ThemeTimePickerProps {
  value: string; // HH:mm (24h)
  ariaLabel: string;
  showIcon?: boolean;
  onChange: (nextHHmm: string) => void;
  onQuickNow?: () => void;
}

const HOURS_12 = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const QUICK_MINUTES = [0, 15, 30, 45];
const ALL_MINUTES = Array.from({ length: 60 }, (_, idx) => idx);

function splitHHmmTo12h(hhmm: string): {
  hour12: number;
  minute: number;
  meridiem: 'AM' | 'PM';
} {
  const total = hhmmToMinutes(hhmm) ?? 0;
  const h24 = Math.floor(total / 60);
  const minute = total % 60;
  const meridiem: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return { hour12, minute, meridiem };
}

function to24hHHmm(hour12: number, minute: number, meridiem: 'AM' | 'PM'): string {
  let h24 = hour12 % 12;
  if (meridiem === 'PM') h24 += 12;
  return minutesToHHmm(h24 * 60 + minute);
}

function formatDisplay12h(hhmm: string): string {
  const { hour12, minute, meridiem } = splitHHmmTo12h(hhmm);
  return `${String(hour12).padStart(2, '0')}:${String(minute).padStart(2, '0')} ${meridiem}`;
}

export function ThemeTimePicker({
  value,
  ariaLabel,
  showIcon = true,
  onChange,
  onQuickNow,
}: ThemeTimePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const minuteListRef = useRef<HTMLDivElement | null>(null);
  const hourListRef = useRef<HTMLDivElement | null>(null);

  const { hour12, minute, meridiem } = splitHHmmTo12h(value);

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

  // Center active hour & minute when popover opens
  useEffect(() => {
    if (!isOpen) return;
    const activeHourBtn = hourListRef.current?.querySelector('[data-active="true"]');
    const activeMinBtn = minuteListRef.current?.querySelector('[data-active="true"]');
    activeHourBtn?.scrollIntoView({ block: 'center' });
    activeMinBtn?.scrollIntoView({ block: 'center' });
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative flex-1">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`flex w-full items-center gap-2 rounded-xl border py-2 pr-2.5 text-left font-mono text-xs transition ${
          showIcon ? 'pl-2.5' : 'pl-3'
        } ${
          isOpen
            ? 'border-emerald-500/60 bg-[var(--cp-surface-elevated)] text-[var(--cp-text)] ring-1 ring-emerald-500/30'
            : 'border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/80 text-[var(--cp-text)] hover:border-emerald-500/40'
        }`}
      >
        {showIcon && <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--cp-text-subtle)]" />}
        <span className="truncate">{formatDisplay12h(value)}</span>
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.97 }}
            transition={{ duration: 0.14 }}
            className="absolute left-0 z-40 mt-2 w-60 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-3 shadow-2xl ring-1 ring-black/15"
          >
            {/* Quick Minute Pills */}
            <div className="mb-2.5 flex items-center justify-between gap-1">
              {QUICK_MINUTES.map((m) => {
                const active = minute === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onChange(to24hHHmm(hour12, m, meridiem))}
                    className={`flex-1 rounded-lg py-1 font-mono text-[11px] font-medium transition ${
                      active
                        ? 'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/40'
                        : 'border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/60 text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                    }`}
                  >
                    :{String(m).padStart(2, '0')}
                  </button>
                );
              })}
            </div>

            {/* 3-Column Hour / Minute / AM-PM Selector */}
            <div className="grid grid-cols-3 gap-1.5">
              {/* Hours */}
              <div
                ref={hourListRef}
                className="h-44 space-y-0.5 overflow-y-auto rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/40 p-1"
              >
                {HOURS_12.map((h) => {
                  const active = hour12 === h;
                  return (
                    <button
                      key={h}
                      type="button"
                      data-active={active}
                      onClick={() => onChange(to24hHHmm(h, minute, meridiem))}
                      className={`w-full rounded-lg py-1 font-mono text-xs transition ${
                        active
                          ? 'bg-emerald-500 font-semibold text-slate-950'
                          : 'text-[var(--cp-text)] hover:bg-[var(--cp-surface-elevated)]'
                      }`}
                    >
                      {String(h).padStart(2, '0')}
                    </button>
                  );
                })}
              </div>

              {/* Minutes */}
              <div
                ref={minuteListRef}
                className="h-44 space-y-0.5 overflow-y-auto rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/40 p-1"
              >
                {ALL_MINUTES.map((m) => {
                  const active = minute === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      data-active={active}
                      onClick={() => onChange(to24hHHmm(hour12, m, meridiem))}
                      className={`w-full rounded-lg py-1 font-mono text-xs transition ${
                        active
                          ? 'bg-emerald-500 font-semibold text-slate-950'
                          : 'text-[var(--cp-text)] hover:bg-[var(--cp-surface-elevated)]'
                      }`}
                    >
                      {String(m).padStart(2, '0')}
                    </button>
                  );
                })}
              </div>

              {/* AM / PM + Footer Action */}
              <div className="flex flex-col justify-between gap-1.5">
                <div className="space-y-1 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/40 p-1">
                  {(['AM', 'PM'] as const).map((period) => {
                    const active = meridiem === period;
                    return (
                      <button
                        key={period}
                        type="button"
                        onClick={() => onChange(to24hHHmm(hour12, minute, period))}
                        className={`w-full rounded-lg py-2 font-mono text-xs font-semibold transition ${
                          active
                            ? 'bg-violet-500 text-white shadow-xs'
                            : 'text-[var(--cp-text-muted)] hover:bg-[var(--cp-surface-elevated)] hover:text-[var(--cp-text)]'
                        }`}
                      >
                        {period}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1">
                  {onQuickNow && (
                    <button
                      type="button"
                      onClick={() => {
                        onQuickNow();
                        setIsOpen(false);
                      }}
                      className="w-full rounded-lg border border-emerald-500/35 bg-emerald-500/10 py-1.5 font-mono text-[11px] font-medium text-emerald-400 transition hover:bg-emerald-500/20"
                    >
                      Now
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="w-full rounded-lg border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)] py-1.5 text-[11px] font-medium text-[var(--cp-text)] transition hover:border-emerald-500/40"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
