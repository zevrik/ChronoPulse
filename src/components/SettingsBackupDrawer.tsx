import { useState } from 'react';
import {
  Cpu,
  Download,
  FileSpreadsheet,
  KeyRound,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type { ThemeMode } from '../types/chrono';
import type { AiEngineStatus } from '../utils/aiStatus';

interface SettingsBackupDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  aiStatus: AiEngineStatus;
  apiKeyInput: string;
  onSaveApiKey: (key: string) => void;
}

export function SettingsBackupDrawer({
  isOpen,
  onClose,
  theme,
  onToggleTheme,
  aiStatus,
  apiKeyInput,
  onSaveApiKey,
}: SettingsBackupDrawerProps) {
  const [draftKey, setDraftKey] = useState(apiKeyInput);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const handleSaveKey = (event: React.FormEvent) => {
    event.preventDefault();
    onSaveApiKey(draftKey.trim());
    setStatusNotice(
      draftKey.trim()
        ? 'Google AI Studio key saved locally (IndexedDB/BYOK ready for Phase 4).'
        : 'API key cleared. Using local rules / Chrome Nano when available.'
    );
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/55 backdrop-blur-xs"
          />

          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Backup and AI Settings"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            className="fixed top-0 right-0 z-50 flex h-full w-full max-w-md flex-col border-l border-[var(--cp-border)] bg-[var(--cp-surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--cp-border)] px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--cp-text)]">
                  Local Storage &amp; AI Engine
                </h2>
                <p className="text-xs text-[var(--cp-text-muted)]">
                  Zero-backend Chrome persistence &amp; Gemini routing
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close drawer"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--cp-border)] text-[var(--cp-text-muted)] transition hover:text-[var(--cp-text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-5">
              {/* Theme Switch */}
              <section className="rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/60 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-medium text-[var(--cp-text)]">Appearance</h3>
                    <p className="text-xs text-[var(--cp-text-muted)]">
                      Dark-first telemetry UI with high-contrast light mode
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="inline-flex items-center gap-2 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] px-3 py-1.5 text-xs font-medium text-[var(--cp-text)] transition hover:border-emerald-500/40"
                  >
                    {theme === 'dark' ? (
                      <>
                        <Moon className="h-3.5 w-3.5 text-violet-400" />
                        <span>Dark</span>
                      </>
                    ) : (
                      <>
                        <Sun className="h-3.5 w-3.5 text-amber-500" />
                        <span>Light</span>
                      </>
                    )}
                  </button>
                </div>
              </section>

              {/* AI Engine Tier Status */}
              <section className="space-y-3 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/60 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    {aiStatus.tier === 'nano-local' ? (
                      <Cpu className="h-4 w-4 text-emerald-400" />
                    ) : (
                      <Sparkles className="h-4 w-4 text-violet-400" />
                    )}
                    <div>
                      <h3 className="text-sm font-medium text-[var(--cp-text)]">
                        {aiStatus.badgeLabel}
                      </h3>
                      <p className="text-xs text-[var(--cp-text-muted)]">{aiStatus.detailText}</p>
                    </div>
                  </div>
                </div>

                <form onSubmit={handleSaveKey} className="space-y-2.5 pt-1">
                  <label
                    htmlFor="gemini-byok-input"
                    className="flex items-center gap-1.5 text-xs font-medium text-[var(--cp-text-muted)]"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Google AI Studio Free Key (BYOK Fallback)</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="gemini-byok-input"
                      type="password"
                      value={draftKey}
                      onChange={(e) => setDraftKey(e.target.value)}
                      placeholder="AIza... (stored only in browser)"
                      className="flex-1 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] px-3 py-2 text-xs text-[var(--cp-text)] placeholder:text-[var(--cp-text-subtle)] focus:border-emerald-500/60 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
                    >
                      Save
                    </button>
                  </div>
                  {statusNotice && (
                    <p className="text-xs text-emerald-400">{statusNotice}</p>
                  )}
                </form>
              </section>

              {/* JSON / CSV Backup Shell */}
              <section className="space-y-3 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/60 p-4">
                <div>
                  <h3 className="text-sm font-medium text-[var(--cp-text)]">
                    Local Backup &amp; Portability
                  </h3>
                  <p className="text-xs text-[var(--cp-text-muted)]">
                    Export or restore your IndexedDB timeline &amp; past-day summaries. API keys are
                    excluded from exports.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      setStatusNotice('JSON backup export will connect to Dexie.js in Phase 2.')
                    }
                    className="flex items-center justify-center gap-2 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] px-3 py-2.5 text-xs font-medium text-[var(--cp-text)] transition hover:border-emerald-500/40"
                  >
                    <Download className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Export JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setStatusNotice('CSV summary export will connect to Dexie.js in Phase 2.')
                    }
                    className="flex items-center justify-center gap-2 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] px-3 py-2.5 text-xs font-medium text-[var(--cp-text)] transition hover:border-violet-500/40"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-violet-400" />
                    <span>Export CSV</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setStatusNotice('JSON restore will connect to Dexie.js in Phase 2.')
                  }
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--cp-border)] bg-[var(--cp-surface)]/60 px-3 py-2.5 text-xs font-medium text-[var(--cp-text-muted)] transition hover:border-emerald-500/40 hover:text-[var(--cp-text)]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Restore from JSON Backup</span>
                </button>
              </section>

              {/* Privacy & Data Boundary Guarantee */}
              <section className="flex gap-3 rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <div className="space-y-1 text-xs text-[var(--cp-text-muted)]">
                  <p className="font-medium text-[var(--cp-text)]">
                    24-Hour Detail Boundary Active
                  </p>
                  <p>
                    Detailed activity names exist only inside the rolling 24h window. After the
                    12:00 AM daily rollup, historical archives keep strictly category durations and
                    percentages.
                  </p>
                </div>
              </section>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
