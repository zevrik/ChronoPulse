import {
  Activity,
  Archive,
  Cpu,
  Database,
  Moon,
  Settings2,
  Sparkles,
  Sun,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { ActiveTab, ThemeMode } from '../types/chrono';
import type { AiEngineStatus } from '../utils/aiStatus';

interface HeaderProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  aiStatus: AiEngineStatus;
  onOpenDrawer: () => void;
}

export function Header({
  activeTab,
  onTabChange,
  theme,
  onToggleTheme,
  aiStatus,
  onOpenDrawer,
}: HeaderProps) {
  const aiDotColor =
    aiStatus.tier === 'nano-local'
      ? 'bg-emerald-400'
      : aiStatus.tier === 'cloud-flash-lite'
        ? 'bg-violet-400'
        : 'bg-amber-400';

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--cp-border)] bg-[var(--cp-bg)]/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand Badge */}
        <div className="flex items-center gap-3">
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 shadow-sm shadow-emerald-500/10">
            <Activity className="h-5 w-5 text-emerald-400" />
            <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
            </span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-semibold tracking-tight text-[var(--cp-text)]">
                ChronoPulse
              </span>
              <span className="hidden rounded-full border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)] px-2 py-0.5 text-[10px] font-medium tracking-wide text-[var(--cp-text-muted)] uppercase sm:inline-block">
                24h Rolling
              </span>
            </div>
            <p className="hidden text-xs text-[var(--cp-text-subtle)] md:block">
              100% Local on Chrome • Post-Midnight Auto-Rollup
            </p>
          </div>
        </div>

        {/* Two-Tab Navigation Switcher */}
        <nav
          aria-label="Primary views"
          className="order-3 flex w-full items-center rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] p-1 sm:order-2 sm:w-auto"
        >
          <TabButton
            id="tab-live"
            isActive={activeTab === 'live'}
            onClick={() => onTabChange('live')}
            icon={<Activity className="h-4 w-4" />}
            label="Live 24h Pulse"
          />
          <TabButton
            id="tab-archive"
            isActive={activeTab === 'archive'}
            onClick={() => onTabChange('archive')}
            icon={<Archive className="h-4 w-4" />}
            label="Past Days Archive"
          />
        </nav>

        {/* Status & Controls */}
        <div className="order-2 flex items-center gap-2 sm:order-3">
          <button
            type="button"
            onClick={onOpenDrawer}
            title={aiStatus.detailText}
            className="hidden items-center gap-2 rounded-full border border-[var(--cp-border)] bg-[var(--cp-surface)] px-3 py-1.5 text-xs font-medium text-[var(--cp-text-muted)] transition hover:border-emerald-500/40 hover:text-[var(--cp-text)] lg:inline-flex"
          >
            <span className={`h-2 w-2 rounded-full ${aiDotColor}`} />
            {aiStatus.tier === 'nano-local' ? (
              <Cpu className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-violet-400" />
            )}
            <span>{aiStatus.badgeLabel}</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] text-[var(--cp-text-muted)] transition hover:border-emerald-500/40 hover:text-[var(--cp-text)]"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4 text-violet-500" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenDrawer}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--cp-border)] bg-[var(--cp-surface)] px-3 py-2 text-xs font-medium text-[var(--cp-text)] transition hover:border-emerald-500/40 hover:bg-[var(--cp-surface-elevated)]"
          >
            <Database className="h-3.5 w-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Backup &amp; AI</span>
            <Settings2 className="h-3.5 w-3.5 text-[var(--cp-text-muted)] sm:hidden" />
          </button>
        </div>
      </div>
    </header>
  );
}

interface TabButtonProps {
  id: string;
  isActive: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}

function TabButton({ id, isActive, onClick, icon, label }: TabButtonProps) {
  return (
    <button
      id={id}
      type="button"
      onClick={onClick}
      className={`relative flex flex-1 items-center justify-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors sm:flex-initial sm:text-sm ${
        isActive
          ? 'text-[var(--cp-text)]'
          : 'text-[var(--cp-text-muted)] hover:text-[var(--cp-text)]'
      }`}
    >
      {isActive && (
        <motion.span
          layoutId="chronopulse-active-tab"
          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          className="absolute inset-0 rounded-lg border border-[var(--cp-border)] bg-[var(--cp-surface-elevated)] shadow-sm"
        />
      )}
      <span className="relative z-10 flex items-center gap-1.5">
        {icon}
        <span>{label}</span>
      </span>
    </button>
  );
}
