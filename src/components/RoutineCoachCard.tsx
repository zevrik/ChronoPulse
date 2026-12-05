import { useState } from 'react';
import { ArrowRight, BrainCircuit, Scissors, ShieldCheck, Sparkles } from 'lucide-react';
import { generateRoutineProductivityCoach } from '../ai/geminiEngine';
import type {
  CoachingGoal,
  DailySummary,
  RoutineSignatureRecord,
  TimelineEntry,
} from '../types/chrono';
import type { RoutineCoachingAdvice } from '../utils/routineAnalyzer';

interface RoutineCoachCardProps {
  entries: TimelineEntry[];
  summaries: DailySummary[];
  goals?: CoachingGoal[];
  signatures?: RoutineSignatureRecord[];
  nowMs: number;
  apiKeys: string[];
  cloudModel: string;
}

export function RoutineCoachCard({
  entries,
  summaries,
  goals,
  signatures,
  nowMs,
  apiKeys,
  cloudModel,
}: RoutineCoachCardProps) {
  const [advice, setAdvice] = useState<RoutineCoachingAdvice | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const handleAnalyze = async () => {
    setIsAnalyzing(true);
    try {
      const result = await generateRoutineProductivityCoach(entries, summaries, nowMs, {
        apiKeys,
        model: cloudModel,
        goals,
        signatures,
      });
      setAdvice(result);
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <section className="space-y-3.5 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
            <BrainCircuit className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[var(--cp-text)]">
              AI Routine Coach
            </h2>
            <p className="text-[11px] text-[var(--cp-text-muted)]">
              Pinpoints which time to cut to boost creativity
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isAnalyzing}
          onClick={handleAnalyze}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-400 transition hover:bg-emerald-500/20 disabled:opacity-60 ${
            isAnalyzing ? 'cp-ai-shimmer' : ''
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>{isAnalyzing ? 'Analyzing...' : advice ? 'Refresh' : 'Analyze Routine'}</span>
        </button>
      </div>

      {!advice ? (
        <p className="rounded-xl border border-dashed border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/40 px-3.5 py-3 text-xs text-[var(--cp-text-muted)]">
          Click <strong className="text-[var(--cp-text)]">Analyze Routine</strong> to inspect your
          last 24h blocks, peak focus window, and multi-day baseline—showing exactly which waste or
          drift to reduce while protecting Daily Necessities.
        </p>
      ) : (
        <div className="space-y-3">
          {/* Summary & Projected Lift */}
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 text-xs">
            <p className="leading-relaxed text-[var(--cp-text)]">{advice.summary}</p>
            {advice.reclaimableMinutes > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2 font-mono text-[11px]">
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-semibold text-emerald-400">
                  +{advice.reclaimableMinutes}m/day reclaimable
                </span>
                <span className="inline-flex items-center gap-1 text-[var(--cp-text-muted)]">
                  <span>{advice.currentProductivityPct}%</span>
                  <ArrowRight className="h-3 w-3 text-emerald-400" />
                  <strong className="text-emerald-400">{advice.projectedProductivityPct}%</strong>
                  <span>Productivity</span>
                </span>
              </div>
            )}
          </div>

          {/* Specific Time-Reduction Targets */}
          {advice.reduceTargets.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold tracking-wide text-[var(--cp-text-muted)] uppercase">
                Time to Reduce → Creative Swap
              </p>
              {advice.reduceTargets.map((item, idx) => (
                <div
                  key={`${item.target}-${idx}`}
                  className="space-y-1 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/60 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-medium text-[var(--cp-text)]">
                      <Scissors className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                      <span>{item.target}</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-400">
                      -{item.cutMinutes}m
                    </span>
                  </div>
                  <p className="pl-5 text-[11px] text-[var(--cp-text-muted)]">{item.action}</p>
                </div>
              ))}
            </div>
          )}

          {/* Protect Daily Necessities + Engine Badge */}
          <div className="flex items-start justify-between gap-2 rounded-xl border border-sky-500/20 bg-sky-500/5 px-3 py-2 text-[11px] text-[var(--cp-text-muted)]">
            <div className="flex items-start gap-1.5">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
              <span>{advice.protectNote}</span>
            </div>
            <span className="shrink-0 rounded border border-[var(--cp-border)] bg-[var(--cp-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--cp-text-subtle)]">
              {advice.sourceLabel}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
