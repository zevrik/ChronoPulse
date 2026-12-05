# ChronoPulse

**Continuous 24-Hour Focus & Behavioral Telemetry — 100% Local on Chrome**

ChronoPulse is a zero-login, local-first time and behavioral analytics web app stored entirely in your browser's `IndexedDB`. Instead of static day-by-day to-do lists, ChronoPulse tracks your life on a **continuous rolling 24-hour live timeline** (`Now - 24h` → `Now`) and automatically distills completed calendar days after **12:00 AM (midnight)** into pure category percentages—letting granular task text fade away after 24 hours.

---

## Key Features

### 1. Continuous Rolling 24-Hour Timeline (`Live 24h Pulse`)
- **Rolling Window (`Now - 24h` to `Now`):** Only activities ending within the past 24 hours appear in detail on your live timeline. Older entries expire from the detailed rail automatically.
- **Theme-Matched Date & Time Composer:** Log tasks with custom dark/light Date & Time popovers, quick duration chips (`+15m`, `+30m`, `+1h`, `End = Now`), or natural text ranges like `2:00 PM - 3:30 PM` and cross-midnight intervals like `11:30pm to 1:15am`.
- **Gap & Midnight Awareness:** Automatically renders a `12:00 AM` midnight divider across cross-midnight schedules and highlights unlogged gaps (`>= 15m`) with one-click **Log gap** triggers.
- **Inline Category Overrides:** Click any entry's category badge to override it—your choice is immediately saved to the local `SHA-256` phrase cache for instant future matching.

### 2. Four Semantic Activity Categories
| Category | Color | Examples |
| :--- | :--- | :--- |
| **Productivity & Creativity** | Emerald (`#10B981`) | Coding, building, studying, writing, design, deep work |
| **Daily Necessities** | Sky (`#0EA5E9`) | Sleeping, toothbrush, fresh up, shower, meals, commute, chores |
| **Fun & Leisure** | Violet (`#8B5CF6`) | Movies, gaming, music, socializing, hobbies, rest |
| **Time Waste** | Coral Rose (`#F43F5E`) | Mindless scrolling, reels/shorts, procrastination, drift |
| **Unlogged / Gap** | Slate (`#64748B`) | Unrecorded time inside the 24h window |

### 3. Post-12:00 AM Auto-Rollup & `Past Days Archive`
- **How Today vs. Past Days Work:**
  - Any work you log **today** stays on **Live 24h Pulse** while today is still in progress.
  - **Past Days Archive** only stores **completed calendar days** (strictly before today). Clicking **Run Rollup Now** checks for any unrolled past calendar days—it will **not** archive today's in-progress data until after `12:00 AM` midnight passes.
  - Cross-midnight entries (e.g., `11:30 PM – 1:15 AM`) are split cleanly at `00:00` so each calendar day receives its exact minutes.
- **Zero Past Task Details:** `dailySummaries` stores strictly numeric durations and percentages (always summing to `100%`)—never raw task descriptions.
- **Morning Recap Card:** On your first open (or tab focus) after `12:00 AM`, ChronoPulse computes yesterday's totals and displays an animated breakdown modal.

### 4. Low-Latency Hybrid Gemini AI & Routine Coach
- **Tiered Classification Pipeline:**
  1. **`SHA-256` Local Cache (`IndexedDB`):** `< 1ms`, `0` tokens for repeated or user-overridden phrases.
  2. **Instant Routine Fast-Path:** Common activities (`sleeping`, `toothbrush`, `fresh up`, `coding`, `reels`, etc.) resolve immediately in `< 1ms` with no network wait.
  3. **Chrome Built-in AI (`window.LanguageModel` / Gemini Nano):** Unlimited offline on-device classification using a reusable session.
  4. **Google AI Studio BYOK (`gemini-3.1-flash-lite` / `gemini-3.8-flash`):** Ultra-compact prompting (`thinkingBudget: 0`, `temperature: 0`), single-request midnight batching, and automatic multi-key rotation on `429 RESOURCE_EXHAUSTED`.
  5. **Optimistic Instant-Log:** Ambiguous entries appear on your timeline immediately while Gemini refines them asynchronously in the background.
- **AI Routine Coach:** Analyzes your rolling 24h tasks, peak productivity window, and multi-day archive to tell you specifically which Waste or drift blocks to reduce to boost Productivity & Creativity—while protecting Daily Necessities.

### 5. Local Portability & Privacy
- **100% Browser Storage:** Powered by `Dexie.js` (`IndexedDB`). Detailed entries older than 48 hours are safely auto-pruned only after their past-day summaries are committed.
- **JSON & CSV Backups:** Export full JSON backups (API keys are automatically excluded) or summary-only CSV files, and restore JSON backups atomically.

---

## Keyboard Shortcuts
- `/` — Focus the activity description input
- `1` / `2` — Switch between **Live 24h Pulse** and **Past Days Archive**
- `Enter` — Submit the activity composer
- `Esc` — Close open drawers, modals, or date/time pickers

---

## Tech Stack
- **Frontend:** React 19, Vite 6, TypeScript (strict mode), Tailwind CSS v4
- **Animation:** `motion` (`motion/react`) with `prefers-reduced-motion` support
- **Charts & Icons:** `Recharts`, custom SVG radial donut ring, `lucide-react`, `date-fns`
- **Persistence:** `Dexie.js` + `dexie-react-hooks` (`IndexedDB`)
- **AI:** Chrome `LanguageModel` API + `@google/genai`
- **Testing:** `Vitest` + `fake-indexeddb`

---

## Local Development

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Typecheck
npm run lint

# Run unit & time-boundary simulation tests
npm test

# Build static production bundle (dist/)
npm run build
```
