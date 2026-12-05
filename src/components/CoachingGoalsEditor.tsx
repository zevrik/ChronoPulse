import { useState } from 'react';
import { Check, SlidersHorizontal, Target } from 'lucide-react';
import { CATEGORY_META, type CoachingGoal } from '../types/chrono';
import type { GoalEvaluation } from '../utils/analyticsEngine';

interface CoachingGoalsEditorProps {
  goals: CoachingGoal[];
  evaluations: GoalEvaluation[];
  onSaveGoals: (nextGoals: CoachingGoal[]) => Promise<void>;
}

function formatMins(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function CoachingGoalsEditor({
  goals,
  evaluations,
  onSaveGoals,
}: CoachingGoalsEditorProps) {
  const [isEditing, setIsEditing] = useState(false);

  const toggleGoal = async (id: CoachingGoal['id']) => {
    const next = goals.map((g) => (g.id === id ? { ...g, enabled: !g.enabled } : g));
    await onSaveGoals(next);
  };

  const updateTarget = async (id: CoachingGoal['id'], targetMinutesPerDay: number) => {
    const clamped = Math.max(10, Math.min(720, targetMinutesPerDay));
    const next = goals.map((g) =>
      g.id === id ? { ...g, targetMinutesPerDay: clamped } : g
    );
    await onSaveGoals(next);
  };

  return (
    <section className="space-y-4 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Target className="h-4 w-4 text-emerald-400" />
          <h3 className="text-sm font-semibold text-[var(--cp-text)]">
            Personalized Coaching Goals
          </h3>
        </div>
        <button
          type="button"
          onClick={() => setIsEditing((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--cp-text)] transition hover:border-emerald-500/40"
        >
          {isEditing ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span>Done</span>
            </>
          ) : (
            <>
              <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-400" />
              <span>Configure Goals</span>
            </>
          )}
        </button>
      </div>

      {/* Active Goal Progress Cards */}
      {evaluations.length === 0 ? (
        <p className="text-xs text-[var(--cp-text-muted)]">
          No coaching goals enabled. Click <strong>Configure Goals</strong> to enable targets like
          Increase Deep Work or Sleep Better.
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-3">
          {evaluations.map(({ goal, actualMinutesPerDay, attainmentPct, status }) => {
            const meta = CATEGORY_META[goal.category];
            const barWidth = Math.min(100, attainmentPct);
            const badgeStyle =
              status === 'exceeded'
                ? 'bg-emerald-500/15 text-emerald-400'
                : status === 'on_track'
                  ? 'bg-sky-500/15 text-sky-400'
                  : 'bg-amber-500/15 text-amber-400';
            const badgeText =
              status === 'exceeded'
                ? 'Exceeded'
                : status === 'on_track'
                  ? 'On Track'
                  : 'Needs Focus';

            return (
              <div
                key={goal.id}
                className="space-y-2 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/50 p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[var(--cp-text)]">{goal.title}</p>
                    <p className="text-[11px] text-[var(--cp-text-muted)]">
                      {goal.direction === 'at_least' ? 'Target ≥' : 'Cap ≤'}{' '}
                      {formatMins(goal.targetMinutesPerDay)}/day
                    </p>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badgeStyle}`}>
                    {badgeText}
                  </span>
                </div>

                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--cp-border)]">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${barWidth}%`, backgroundColor: meta.hex }}
                  />
                </div>

                <div className="flex items-center justify-between font-mono text-[11px] text-[var(--cp-text-muted)]">
                  <span>Actual: {formatMins(actualMinutesPerDay)}/day</span>
                  <span style={{ color: meta.hex }}>{attainmentPct}%</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Configurable Goal Editor */}
      {isEditing && (
        <div className="space-y-2.5 border-t border-[var(--cp-border)] pt-3.5">
          <p className="text-xs font-medium text-[var(--cp-text-muted)]">
            Toggle goals and adjust daily targets (minutes/day):
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {goals.map((goal) => (
              <div
                key={goal.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/40 px-3 py-2"
              >
                <label className="flex cursor-pointer items-center gap-2.5 text-xs">
                  <input
                    type="checkbox"
                    checked={goal.enabled}
                    onChange={() => void toggleGoal(goal.id)}
                    className="h-4 w-4 accent-emerald-500"
                  />
                  <div>
                    <p className="font-medium text-[var(--cp-text)]">{goal.title}</p>
                    <p className="text-[11px] text-[var(--cp-text-subtle)]">{goal.description}</p>
                  </div>
                </label>

                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={10}
                    max={720}
                    step={15}
                    aria-label={`${goal.title} target minutes`}
                    value={goal.targetMinutesPerDay}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isNaN(val)) void updateTarget(goal.id, val);
                    }}
                    className="w-16 rounded-lg border border-[var(--cp-border)] bg-[var(--cp-surface)] px-2 py-1 text-right font-mono text-xs text-[var(--cp-text)] focus:border-emerald-500/60 focus:outline-none"
                  />
                  <span className="font-mono text-[11px] text-[var(--cp-text-subtle)]">m</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
