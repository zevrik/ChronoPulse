import { useState } from 'react';
import { Cpu, Database, KeyRound, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { AiEngineStatus } from '../utils/aiStatus';

interface OnboardingModalProps {
  isOpen: boolean;
  aiStatus: AiEngineStatus;
  initialKeys: string[];
  onClose: () => void;
  onSaveApiKeys: (keys: string[]) => Promise<void>;
  onLoadDemoData: () => Promise<void>;
}

export function OnboardingModal({
  isOpen,
  aiStatus,
  initialKeys,
  onClose,
  onSaveApiKeys,
  onLoadDemoData,
}: OnboardingModalProps) {
  const [keysText, setKeysText] = useState(() => initialKeys.join('\n'));
  const [isBusy, setIsBusy] = useState(false);

  const handleSaveKeys = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsBusy(true);
    try {
      const parsed = keysText
        .split(/[\n,]+/)
        .map((k) => k.trim())
        .filter(Boolean);
      await onSaveApiKeys(parsed);
      onClose();
    } finally {
      setIsBusy(false);
    }
  };

  const handleDemoWithSample = async () => {
    setIsBusy(true);
    try {
      await onLoadDemoData();
      onClose();
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="ChronoPulse AI Setup"
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            className="w-full max-w-xl overflow-hidden rounded-3xl border border-[var(--cp-border)] bg-[var(--cp-surface)] shadow-2xl"
          >
            <div className="relative border-b border-[var(--cp-border)] p-6">
              <button
                type="button"
                onClick={onClose}
                aria-label="Dismiss setup"
                className="absolute top-4 right-4 flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--cp-border)] text-[var(--cp-text-muted)] transition hover:text-[var(--cp-text)]"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-emerald-400 uppercase">
                <Sparkles className="h-3.5 w-3.5" />
                <span>30-Second Local AI Setup</span>
              </div>
              <h2 className="mt-1 text-xl font-semibold text-[var(--cp-text)]">
                Welcome to ChronoPulse
              </h2>
              <p className="mt-1 text-xs text-[var(--cp-text-muted)]">
                100% local on Chrome. Your rolling 24h timeline and past-day percentages never leave
                your browser.
              </p>
            </div>

            <div className="space-y-5 p-6">
              {/* Tier Status Summary */}
              <div className="flex items-start gap-3 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/60 p-4">
                <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <div className="text-xs">
                  <p className="font-semibold text-[var(--cp-text)]">
                    Detected Engine: {aiStatus.badgeLabel}
                  </p>
                  <p className="mt-0.5 text-[var(--cp-text-muted)]">{aiStatus.detailText}</p>
                </div>
              </div>

              {/* Multi-Key BYOK Form */}
              <form onSubmit={handleSaveKeys} className="space-y-3">
                <label
                  htmlFor="onboarding-keys"
                  className="flex items-center gap-1.5 text-xs font-medium text-[var(--cp-text)]"
                >
                  <KeyRound className="h-3.5 w-3.5 text-violet-400" />
                  <span>Optional: Google AI Studio Free Key(s) (1–3 keys for 429 rotation)</span>
                </label>
                <textarea
                  id="onboarding-keys"
                  rows={2}
                  value={keysText}
                  onChange={(e) => setKeysText(e.target.value)}
                  placeholder="Paste one or more AIza... keys (comma or newline separated) — or leave blank for Demo Mode"
                  className="w-full rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)] px-3 py-2 font-mono text-xs text-[var(--cp-text)] placeholder:text-[var(--cp-text-subtle)] focus:border-emerald-500/60 focus:outline-none"
                />

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleDemoWithSample}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/35 bg-violet-500/10 px-3.5 py-2 text-xs font-medium text-violet-300 transition hover:bg-violet-500/20 disabled:opacity-50"
                  >
                    <Database className="h-3.5 w-3.5" />
                    <span>Load Sample 24h + Archive Demo</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="rounded-xl border border-[var(--cp-border)] px-3.5 py-2 text-xs font-medium text-[var(--cp-text-muted)] transition hover:text-[var(--cp-text)]"
                    >
                      Instant Demo Mode
                    </button>
                    <button
                      type="submit"
                      disabled={isBusy}
                      className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                    >
                      Save &amp; Continue
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
