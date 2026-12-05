import { motion, useReducedMotion } from 'motion/react';

/**
 * Subtle project-themed ambient backdrop:
 * - Semantic telemetry glows (Emerald Productivity, Sky Necessities, Violet Fun)
 * - Slow orbital 24-hour radar rings & faint pulse wave
 * - Automatically static when prefers-reduced-motion is enabled
 */
export function AmbientPulseBackground() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* Subtle telemetry dot matrix */}
      <div
        className="absolute inset-0 opacity-[0.045] dark:opacity-[0.07]"
        style={{
          backgroundImage:
            'radial-gradient(circle, currentColor 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      {/* Emerald (Productivity) drifting aurora */}
      <motion.div
        className="absolute -top-36 -left-32 h-[420px] w-[420px] rounded-full bg-emerald-500/12 blur-[110px] dark:bg-emerald-500/14"
        animate={
          prefersReducedMotion
            ? undefined
            : {
                x: [0, 36, -18, 0],
                y: [0, 24, 42, 0],
                scale: [1, 1.08, 0.96, 1],
              }
        }
        transition={{ duration: 22, repeat: Infinity, ease: 'easeInOut' }}
      />

      {/* Violet (Fun) & Sky (Necessities) drifting aurora */}
      <motion.div
        className="absolute top-1/4 -right-36 h-[440px] w-[440px] rounded-full bg-violet-500/10 blur-[120px] dark:bg-violet-500/14"
        animate={
          prefersReducedMotion
            ? undefined
            : {
                x: [0, -32, 16, 0],
                y: [0, -28, 22, 0],
                scale: [1, 0.94, 1.07, 1],
              }
        }
        transition={{ duration: 26, repeat: Infinity, ease: 'easeInOut' }}
      />

      <motion.div
        className="absolute -bottom-40 left-1/3 h-[380px] w-[380px] rounded-full bg-sky-500/10 blur-[110px] dark:bg-sky-500/12"
        animate={
          prefersReducedMotion
            ? undefined
            : {
                x: [0, 28, -24, 0],
                y: [0, -20, 14, 0],
              }
        }
        transition={{ duration: 24, repeat: Infinity, ease: 'easeInOut' }}
      />

      {/* Slow rotating 24h orbital ring watermark */}
      <motion.svg
        viewBox="0 0 600 600"
        className="absolute -right-44 -bottom-44 h-[520px] w-[520px] text-emerald-500/[0.06] dark:text-emerald-400/[0.06]"
        animate={prefersReducedMotion ? undefined : { rotate: 360 }}
        transition={{ duration: 120, repeat: Infinity, ease: 'linear' }}
      >
        <circle
          cx="300"
          cy="300"
          r="240"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeDasharray="6 14"
        />
        <circle
          cx="300"
          cy="300"
          r="185"
          fill="none"
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="2 10"
        />
        <circle cx="300" cy="60" r="4" fill="currentColor" />
      </motion.svg>

      {/* Faint traveling ChronoPulse heartbeat line */}
      <svg
        viewBox="0 0 1200 120"
        preserveAspectRatio="none"
        className="absolute top-1/2 left-0 h-24 w-full -translate-y-1/2 opacity-[0.04] dark:opacity-[0.06]"
      >
        <motion.path
          d="M0 60 H420 L450 60 L470 28 L492 94 L514 42 L530 60 H1200"
          fill="none"
          stroke="url(#cp-pulse-grad)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0.25, pathOffset: 0 }}
          animate={
            prefersReducedMotion
              ? { pathLength: 1, pathOffset: 0 }
              : { pathOffset: [0, 1] }
          }
          transition={
            prefersReducedMotion
              ? undefined
              : { duration: 12, repeat: Infinity, ease: 'linear' }
          }
        />
        <defs>
          <linearGradient id="cp-pulse-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#10B981" stopOpacity="0" />
            <stop offset="45%" stopColor="#10B981" stopOpacity="1" />
            <stop offset="65%" stopColor="#0EA5E9" stopOpacity="1" />
            <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}
