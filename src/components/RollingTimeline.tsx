import { useState } from 'react';
import { format, subHours } from 'date-fns';
import { Layers, MoonStar, PlusCircle, Tag, Trash2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CATEGORY_META,
  CATEGORY_ORDER,
  CONTEXT_LABELS,
  CONTEXT_META,
  type ActivityCategory,
  type ContextLabel,
  type TimelineEntry,
} from '../types/chrono';
import { buildContinuousTimelineItems } from '../utils/timelineEngine';

interface RollingTimelineProps {
  entries: TimelineEntry[];
  nowMs: number;
  contextFilter?: ContextLabel | 'all';
  onLogGap: (startTimestamp: number, endTimestamp: number) => void;
  onOverrideCategory: (id: string, nextCategory: ActivityCategory) => Promise<void>;
  onOverrideContext: (id: string, nextContext: ContextLabel | null) => Promise<void>;
  onDeleteEntry: (id: string) => Promise<void>;
}

function formatDurationShort(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function RollingTimeline({
  entries,
  nowMs,
  contextFilter = 'all',
  onLogGap,
  onOverrideCategory,
  onOverrideContext,
  onDeleteEntry,
}: RollingTimelineProps) {
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);

  const now = new Date(nowMs);
  const windowStart = subHours(now, 24);
  const items = buildContinuousTimelineItems(entries, nowMs, 15);

  return (
    <section className="rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold text-[var(--cp-text)]">
            Continuous 24-Hour Timeline
          </h2>
          {contextFilter !== 'all' && (
            <span
              className="rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor: `${CONTEXT_META[contextFilter].hex}20`,
                color: CONTEXT_META[contextFilter].hex,
              }}
            >
              #{CONTEXT_META[contextFilter].label.toLowerCase()}
            </span>
          )}
        </div>
        <span className="font-mono text-xs text-[var(--cp-text-subtle)]">
          Live Window: [Now - 24h] → [Now]
        </span>
      </div>

      <div className="relative space-y-3 pl-6 before:absolute before:top-2 before:bottom-2 before:left-2.5 before:w-px before:bg-[var(--cp-border)]">
        {/* Live Edge (Now) */}
        <div className="relative flex items-center justify-between rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3.5 py-2.5">
          <span className="absolute -left-[19px] h-2.5 w-2.5 rounded-full bg-emerald-400 ring-4 ring-[var(--cp-surface)]" />
          <span className="text-xs font-medium text-emerald-400">
            Live Edge • {format(now, 'MMM d, HH:mm')} (Now)
          </span>
          <span className="text-xs text-[var(--cp-text-muted)]">
            {entries.length === 0
              ? contextFilter === 'all'
                ? 'Log an activity above or click a gap below'
                : `No #${CONTEXT_META[contextFilter].label.toLowerCase()} entries in past 24h`
              : `${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} shown`}
          </span>
        </div>

        <AnimatePresence initial={false}>
          {items.map((item) => {
            if (item.type === 'midnight') {
              return (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="relative flex items-center gap-2 py-1"
                >
                  <span className="absolute -left-[18px] h-2 w-2 rounded-full bg-violet-400 ring-4 ring-[var(--cp-surface)]" />
                  <MoonStar className="h-3.5 w-3.5 text-violet-400" />
                  <span className="font-mono text-[11px] font-medium tracking-wider text-violet-400 uppercase">
                    12:00 AM • {item.dateLabel}
                  </span>
                  <div className="h-px flex-1 border-t border-dashed border-violet-500/35" />
                </motion.div>
              );
            }

            if (item.type === 'gap') {
              if (contextFilter !== 'all') return null;
              return (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="relative flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-500/30 bg-slate-500/5 px-3.5 py-2"
                >
                  <span className="absolute -left-[18px] h-2 w-2 rounded-full bg-slate-500 ring-4 ring-[var(--cp-surface)]" />
                  <div className="text-xs text-[var(--cp-text-muted)]">
                    <span className="font-medium text-slate-400">Unlogged gap</span> •{' '}
                    <span className="font-mono">
                      {format(new Date(item.startTimestamp), 'HH:mm')} –{' '}
                      {format(new Date(item.endTimestamp), 'HH:mm')}
                    </span>{' '}
                    ({formatDurationShort(item.durationMinutes)})
                  </div>
                  <button
                    type="button"
                    onClick={() => onLogGap(item.startTimestamp, item.endTimestamp)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--cp-border)] bg-[var(--cp-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--cp-text)] transition hover:border-emerald-500/40 hover:text-emerald-400"
                  >
                    <PlusCircle className="h-3 w-3" />
                    <span>Log gap</span>
                  </button>
                </motion.div>
              );
            }

            const { entry, isPartialAtCutoff } = item;
            const meta = CATEGORY_META[entry.category];
            const ctxMeta = entry.contextLabel ? CONTEXT_META[entry.contextLabel] : null;
            const isEditing = editingEntryId === entry.id;

            return (
              <motion.article
                key={entry.id}
                layout
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="group relative rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/65 p-3.5 transition hover:border-slate-500/40"
                style={{
                  borderLeftWidth: '3px',
                  borderLeftColor: meta.hex,
                }}
              >
                <span
                  className="absolute top-4 -left-[19px] h-2.5 w-2.5 rounded-full ring-4 ring-[var(--cp-surface)]"
                  style={{ backgroundColor: meta.hex }}
                />

                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-sm font-medium text-[var(--cp-text)]">
                        {entry.title}
                      </h3>
                      {ctxMeta && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingEntryId((prev) => (prev === entry.id ? null : entry.id))
                          }
                          className="rounded-md px-1.5 py-0.5 text-[10px] font-medium transition hover:opacity-80"
                          style={{
                            backgroundColor: `${ctxMeta.hex}18`,
                            color: ctxMeta.hex,
                          }}
                        >
                          #{ctxMeta.label.toLowerCase()}
                        </button>
                      )}
                      {isPartialAtCutoff && (
                        <span className="rounded bg-slate-500/15 px-1.5 py-0.5 text-[10px] font-medium text-[var(--cp-text-muted)]">
                          Partially before 24h cutoff
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-xs text-[var(--cp-text-muted)]">
                      {format(new Date(entry.startTimestamp), 'MMM d, HH:mm')} –{' '}
                      {format(new Date(entry.endTimestamp), 'MMM d, HH:mm')} •{' '}
                      <span className="font-semibold text-[var(--cp-text)]">
                        {formatDurationShort(entry.durationMinutes)}
                      </span>
                    </p>
                    <p className="text-[11px] text-[var(--cp-text-subtle)]">
                      {entry.aiReasoning}
                    </p>
                  </div>

                  {/* Category Override Pill, Context Trigger & Delete */}
                  <div className="flex items-center gap-1.5">
                    {entry.aiReasoning.includes('Refining with Gemini AI') && (
                      <span className="cp-ai-shimmer rounded-full border border-emerald-500/30 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                        Refining...
                      </span>
                    )}
                    {!ctxMeta && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingEntryId((prev) => (prev === entry.id ? null : entry.id))
                        }
                        title="Add context tag"
                        className="rounded-lg p-1 text-[var(--cp-text-subtle)] opacity-60 transition hover:bg-[var(--cp-surface)] hover:text-[var(--cp-text)] group-hover:opacity-100"
                      >
                        <Tag className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setEditingEntryId((prev) => (prev === entry.id ? null : entry.id))
                      }
                      title="Click to override category or context"
                      className="rounded-full px-2.5 py-1 text-[11px] font-semibold transition hover:opacity-85"
                      style={{
                        backgroundColor: `${meta.hex}20`,
                        color: meta.hex,
                        border: `1px solid ${meta.hex}40`,
                      }}
                    >
                      {meta.shortLabel}
                    </button>

                    <button
                      type="button"
                      onClick={() => void onDeleteEntry(entry.id)}
                      aria-label={`Delete ${entry.title}`}
                      className="rounded-lg p-1.5 text-[var(--cp-text-subtle)] opacity-70 transition hover:bg-rose-500/10 hover:text-rose-400 group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Inline Category & Context Override Switcher */}
                {isEditing && (
                  <div className="mt-3 space-y-2 border-t border-[var(--cp-border)] pt-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-[var(--cp-text-muted)]">
                        Category (teaches local cache):
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {CATEGORY_ORDER.map((cat) => {
                          const catMeta = CATEGORY_META[cat];
                          const active = entry.category === cat;
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={async () => {
                                await onOverrideCategory(entry.id, cat);
                                setEditingEntryId(null);
                              }}
                              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                                active ? 'ring-1' : 'opacity-75 hover:opacity-100'
                              }`}
                              style={{
                                backgroundColor: `${catMeta.hex}22`,
                                color: catMeta.hex,
                                borderColor: active ? catMeta.hex : 'transparent',
                              }}
                            >
                              {catMeta.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-[var(--cp-text-muted)]">
                        Context tag (optional):
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await onOverrideContext(entry.id, null);
                            setEditingEntryId(null);
                          }}
                          className={`rounded-md px-2 py-0.5 text-[11px] transition ${
                            !entry.contextLabel
                              ? 'bg-[var(--cp-surface)] text-[var(--cp-text)] ring-1 ring-[var(--cp-border)]'
                              : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
                          }`}
                        >
                          None
                        </button>
                        {CONTEXT_LABELS.map((ctx) => {
                          const cMeta = CONTEXT_META[ctx];
                          const active = entry.contextLabel === ctx;
                          return (
                            <button
                              key={ctx}
                              type="button"
                              onClick={async () => {
                                await onOverrideContext(entry.id, ctx);
                                setEditingEntryId(null);
                              }}
                              className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                                active ? 'ring-1' : 'opacity-80 hover:opacity-100'
                              }`}
                              style={{
                                backgroundColor: `${cMeta.hex}20`,
                                color: cMeta.hex,
                                borderColor: active ? cMeta.hex : 'transparent',
                              }}
                            >
                              #{cMeta.label.toLowerCase()}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </motion.article>
            );
          })}
        </AnimatePresence>

        {/* Rolling 24h Cutoff */}
        <div className="relative flex items-center justify-between rounded-xl border border-dashed border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/40 px-3.5 py-2.5">
          <span className="absolute -left-[18px] h-2 w-2 rounded-full bg-slate-500 ring-4 ring-[var(--cp-surface)]" />
          <span className="font-mono text-xs text-[var(--cp-text-muted)]">
            Rolling Cutoff • {format(windowStart, 'MMM d, HH:mm')}
          </span>
          <span className="text-xs text-[var(--cp-text-subtle)]">
            Entries older than 24h exit automatically
          </span>
        </div>
      </div>
    </section>
  );
}
