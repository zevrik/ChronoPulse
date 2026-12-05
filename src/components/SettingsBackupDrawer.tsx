import { useEffect, useRef, useState } from 'react';
import {
  Cpu,
  Database,
  Download,
  FileSpreadsheet,
  KeyRound,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  buildBackupJson,
  buildDailySummariesCsv,
  restoreBackupJson,
  triggerFileDownload,
} from '../db/backupService';
import { pruneAgedTimelineEntries } from '../db/chronoRepository';
import type { ThemeMode } from '../types/chrono';
import type { AiEngineStatus } from '../utils/aiStatus';

interface SettingsBackupDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  aiStatus: AiEngineStatus;
  apiKeyInput: string;
  onSaveApiKey: (key: string) => Promise<void> | void;
  rollingCount: number;
  totalEntriesCount: number;
  summariesCount: number;
  cacheCount: number;
  autoPruneHours: number;
}

export function SettingsBackupDrawer({
  isOpen,
  onClose,
  theme,
  onToggleTheme,
  aiStatus,
  apiKeyInput,
  onSaveApiKey,
  rollingCount,
  totalEntriesCount,
  summariesCount,
  cacheCount,
  autoPruneHours,
}: SettingsBackupDrawerProps) {
  const [draftKey, setDraftKey] = useState(apiKeyInput);
  const [statusNotice, setStatusNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDraftKey(apiKeyInput);
    }
  }, [apiKeyInput, isOpen]);

  const handleSaveKey = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsBusy(true);
    try {
      await onSaveApiKey(draftKey.trim());
      setStatusNotice({
        type: 'success',
        text: draftKey.trim()
          ? 'Google AI Studio key saved locally in IndexedDB.'
          : 'API key cleared. Using local rules / Chrome Nano when available.',
      });
    } catch (error) {
      setStatusNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Failed to save API key.',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleExportJson = async () => {
    setIsBusy(true);
    try {
      const payload = await buildBackupJson();
      const stamp = new Date().toISOString().slice(0, 10);
      triggerFileDownload(
        `chronopulse-backup-${stamp}.json`,
        JSON.stringify(payload, null, 2),
        'application/json'
      );
      setStatusNotice({
        type: 'success',
        text: `Exported ${payload.timelineEntries.length} entries & ${payload.dailySummaries.length} daily summaries (API keys excluded).`,
      });
    } catch (error) {
      setStatusNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Failed to export JSON backup.',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleExportCsv = async () => {
    setIsBusy(true);
    try {
      const csv = await buildDailySummariesCsv();
      const stamp = new Date().toISOString().slice(0, 10);
      triggerFileDownload(`chronopulse-summaries-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
      setStatusNotice({
        type: 'success',
        text: `Exported ${summariesCount} past-day summary rows to CSV (zero task details).`,
      });
    } catch (error) {
      setStatusNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Failed to export CSV.',
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setIsBusy(true);
    try {
      const raw = await file.text();
      const result = await restoreBackupJson(raw);
      setStatusNotice({
        type: 'success',
        text: `Restored ${result.entriesRestored} timeline entries, ${result.summariesRestored} daily summaries, and ${result.cacheRestored} cached rules.`,
      });
    } catch (error) {
      setStatusNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Failed to restore JSON backup.',
      });
    } finally {
      event.target.value = '';
      setIsBusy(false);
    }
  };

  const handleRunPrune = async () => {
    setIsBusy(true);
    try {
      const removed = await pruneAgedTimelineEntries(Date.now(), autoPruneHours);
      setStatusNotice({
        type: 'success',
        text:
          removed > 0
            ? `Pruned ${removed} already-summarized entries older than ${autoPruneHours}h.`
            : `No eligible entries older than ${autoPruneHours}h needed pruning.`,
      });
    } catch (error) {
      setStatusNotice({
        type: 'error',
        text: error instanceof Error ? error.message : 'Prune failed.',
      });
    } finally {
      setIsBusy(false);
    }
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
                  IndexedDB persistence (Dexie.js) &amp; Gemini routing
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

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              {/* IndexedDB Live Telemetry */}
              <section className="space-y-3 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/60 p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Database className="h-4 w-4 text-emerald-400" />
                    <h3 className="text-sm font-medium text-[var(--cp-text)]">
                      Chrome IndexedDB Stores
                    </h3>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleRunPrune}
                    title={`Prune entries older than ${autoPruneHours}h that are already rolled up`}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--cp-border)] bg-[var(--cp-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--cp-text-muted)] transition hover:border-emerald-500/40 hover:text-[var(--cp-text)] disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Prune &gt;{autoPruneHours}h</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-2.5">
                    <p className="font-mono text-base font-semibold text-emerald-400">
                      {rollingCount}
                    </p>
                    <p className="text-[11px] text-[var(--cp-text-muted)]">Live 24h</p>
                  </div>
                  <div className="rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-2.5">
                    <p className="font-mono text-base font-semibold text-violet-400">
                      {summariesCount}
                    </p>
                    <p className="text-[11px] text-[var(--cp-text-muted)]">Past Days</p>
                  </div>
                  <div className="rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-2.5">
                    <p className="font-mono text-base font-semibold text-[var(--cp-text)]">
                      {cacheCount}
                    </p>
                    <p className="text-[11px] text-[var(--cp-text-muted)]">SHA Cache</p>
                  </div>
                </div>
                <p className="text-[11px] text-[var(--cp-text-subtle)]">
                  Total raw entries in store: {totalEntriesCount} (auto-pruned after {autoPruneHours}h once
                  committed to dailySummaries).
                </p>
              </section>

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
                      placeholder="AIza... (stored only in IndexedDB)"
                      className="flex-1 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] px-3 py-2 text-xs text-[var(--cp-text)] placeholder:text-[var(--cp-text-subtle)] focus:border-emerald-500/60 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isBusy}
                      className="rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                    >
                      Save
                    </button>
                  </div>
                </form>
              </section>

              {/* JSON / CSV Backup */}
              <section className="space-y-3 rounded-2xl border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)]/60 p-4">
                <div>
                  <h3 className="text-sm font-medium text-[var(--cp-text)]">
                    Local Backup &amp; Portability
                  </h3>
                  <p className="text-xs text-[var(--cp-text-muted)]">
                    Export or restore your IndexedDB timeline &amp; past-day summaries. API keys are
                    always excluded from exports.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleExportJson}
                    className="flex items-center justify-center gap-2 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] px-3 py-2.5 text-xs font-medium text-[var(--cp-text)] transition hover:border-emerald-500/40 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Export JSON</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleExportCsv}
                    className="flex items-center justify-center gap-2 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] px-3 py-2.5 text-xs font-medium text-[var(--cp-text)] transition hover:border-violet-500/40 disabled:opacity-50"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-violet-400" />
                    <span>Export CSV</span>
                  </button>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--cp-border)] bg-[var(--cp-surface)]/60 px-3 py-2.5 text-xs font-medium text-[var(--cp-text-muted)] transition hover:border-emerald-500/40 hover:text-[var(--cp-text)] disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Restore from JSON Backup</span>
                </button>

                {statusNotice && (
                  <p
                    className={`text-xs ${
                      statusNotice.type === 'error' ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {statusNotice.text}
                  </p>
                )}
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
