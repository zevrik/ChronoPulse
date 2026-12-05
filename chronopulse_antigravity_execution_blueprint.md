# ChronoPulse — Antigravity Execution Blueprint
**Local-First Rolling 24-Hour AI Time & Behavioral Analytics Platform**

---

## 1. Product Identity & Core Behavioral Architecture

### 1.1 Official Product Name & Positioning
* **Product Name:** **ChronoPulse** (Tagline: *Continuous 24-Hour Focus & Behavioral Telemetry — 100% Local on Chrome*)
* **Core Philosophy:** Unlike rigid calendar or day-bucketed to-do apps, **ChronoPulse** operates on a **continuous, rolling 24-hour live timeline** (`Now - 24h` to `Now`) combined with an **automated post-12:00 AM daily rollup engine** that permanently distills older days into pure category percentages—stripping away granular activity text after 24 hours for clean long-term analytics and mental clarity.

### 1.2 Core Functional Rules (Mandatory System Behavior)
1. **Continuous Rolling 24-Hour Live Timeline (Entry & Detail View):**
   * The primary workspace is **not** split into static "Monday / Tuesday" pages. Instead, it renders a **continuous vertical interactive timeline** displaying only the **past 24 hours** (`currentTime - 24 hours` up to `currentTime`).
   * As the user completes tasks throughout the day (or across midnight, e.g., 11:00 PM to 2:00 AM), they log each entry with an explicit **Date & Time range** (defaulting to current date/time for zero-friction entry).
   * Detailed activity titles, descriptions, timestamps, and AI reasoning are **only visible within this rolling 24-hour window**. Once an entry ages past 24 hours, its granular text detail drops off the live timeline.
2. **Post-12:00 AM First-Open Daily Rollup & Percentage Calculation:**
   * Every calendar day after **12:00 AM (midnight)**, the **first time the user opens ChronoPulse**, an automated **Midnight Rollup Engine** triggers with a smooth summary modal/banner.
   * It gathers all unrolled activities from the completed previous calendar day (`00:00` to `23:59`), invokes Gemini AI (if any entries were not yet classified), calculates the exact percentage breakdown across **Productivity & Creativity**, **Fun & Leisure**, and **Time Waste**, and commits a compact summary record to `IndexedDB`.
3. **Historical Past-Days Archive (Category Totals Only — Zero Task Details):**
   * When viewing any past day older than the rolling 24-hour window (via the History / Trends view), ChronoPulse **does not show individual activity logs or text descriptions**.
   * It displays **strictly how much time and percentage** was invested in each bucket (e.g., `Dec 4: 58% Productivity (7h 15m) • 27% Fun (3h 20m) • 15% Waste (1h 50m)`).

---

## 2. Gemini Model Selection & Unlimited Usage Architecture

To guarantee high rate limits and practical **unlimited daily usage** with zero backend server costs, **ChronoPulse** implements a three-tier hybrid Gemini routing strategy:

### 2.1 Recommended Gemini Models (Late 2026 Lineup)

| Tier / Role | Model / API | Cost & Quota Profile | Role in ChronoPulse |
| :--- | :--- | :--- | :--- |
| **Tier 1: Unlimited Local** | **Chrome Built-in AI (`window.LanguageModel` / Gemini Nano)** | **100% Free, Unlimited Requests**, zero latency, runs offline on device | Real-time classification of each new timeline entry as you log it |
| **Tier 2: High-Volume Cloud** | **`gemini-3.1-flash-lite`** (Google AI Studio Free Tier BYOK) | Highest free-tier RPM/RPD among cloud models; minimal token footprint | Fast structured JSON classification & 12:00 AM midnight rollup batching |
| **Tier 3: Weekly Trend AI** | **`gemini-3.8-flash`** (Google AI Studio Free Tier BYOK) | High-reasoning free-tier model with native JSON schema enforcement | Multi-week behavioral balance insights from aggregated percentages |

### 2.2 Engineering Strategies for Effective "Unlimited" Usage
1. **On-Device First via Chrome Prompt API (`window.LanguageModel`):** Uses Chrome's native local Gemini Nano model for unlimited, zero-quota classification of every timeline entry without touching the network.
2. **Smart Batching at the 12:00 AM Rollup:** If running on a cloud BYOK key (`gemini-3.1-flash-lite`), ChronoPulse batches unclassified entries into a single JSON request during the post-12:00 AM daily calculation—requiring as little as **1 API call per day**.
3. **Deterministic `SHA-256` & User Dictionary Caching:** Previously classified activity phrases (e.g., `"watched movie"`, `"coding"`, `"instagram reels"`) are cached in Chrome `IndexedDB` and resolve instantaneously in `< 1 ms` with `0` tokens consumed.
4. **Multi-Project Free Key Rotation:** Power users can optionally add 2–3 free Google AI Studio keys from separate projects; the router automatically rotates keys if HTTP `429 RESOURCE_EXHAUSTED` ever occurs.

---

## 3. Recommended Tech Stack

* **Framework:** Vite + React 19 + TypeScript (Strict Mode)
* **Styling:** Tailwind CSS v4 + CSS Custom Properties (Dark-First SaaS Theme + Light Mode)
* **Motion & Physics:** `motion` (Framer Motion) for rolling timeline node animations, midnight summary reveal, and spring counters
* **Data Visualization:** Custom animated SVG Radial Donut gauge + proportional 24-hour timeline rail + `Recharts` historical stacked percentage bars
* **Local Persistence:** `Dexie.js` (Chrome `IndexedDB`) + JSON/CSV Backup Export & Restore
* **AI Integration:** Native Chrome `LanguageModel` API + `@google/genai` SDK with strict `responseSchema`

---

## 4. Detailed Implementation Phases (For Antigravity Execution)

---

### Phase 1: ChronoPulse Scaffolding, Brand Identity & SaaS Shell
**Objective:** Initialize the **ChronoPulse** workspace with a sleek, continuous-timeline layout and semantic color system.

* **Step 1.1 — Project Setup:** Initialize Vite + React 19 + TypeScript with Tailwind CSS, `lucide-react`, `date-fns`, and `motion`.
* **Step 1.2 — Brand & Semantic Color Tokens:**
  * **Productivity & Creativity:** Emerald / Electric Teal (`#10B981`)
  * **Fun & Leisure:** Violet / Indigo (`#8B5CF6`)
  * **Time Waste:** Coral Rose / Amber (`#F43F5E`)
  * **Unlogged / Neutral Gap:** Slate (`#64748B`)
* **Step 1.3 — Navigation Architecture:** Build a clean two-tab SaaS header:
  1. **Live 24h Pulse (Primary View):** Continuous rolling 24-hour timeline + live category percentage ring.
  2. **Past Days Archive (Aggregated View):** Historical calendar/bar charts showing **only category percentages and hours invested per past day** (no task details).
  * Include AI status badge (`Gemini Nano Local` / `Gemini 3.1 Flash-Lite`) and local backup/settings drawer.
* **Acceptance Criteria:** App renders the **ChronoPulse** header, switches smoothly between *Live 24h Pulse* and *Past Days Archive*, and maintains 60fps responsiveness.

---

### Phase 2: Local-First Chrome Storage & 24-Hour Data Lifecycle (`IndexedDB`)
**Objective:** Architect Chrome `IndexedDB` stores that separate detailed 24-hour timeline entries from permanently summarized past-day records.

* **Step 2.1 — Two-Tier `IndexedDB` Schema (`Dexie.js`):**
  * `timelineEntries` (Detailed Rolling Store): `{ id: string, startTimestamp: number, endTimestamp: number, durationMinutes: number, title: string, category: 'PRODUCTIVITY' | 'FUN' | 'WASTE', aiReasoning: string, rolledUpDate: string | null }`
    * *Query Rule:* UI queries strictly `WHERE endTimestamp >= (Date.now() - 86400000)` so only the **past 24 hours** of detailed work ever appear on screen.
  * `dailySummaries` (Permanent Aggregate Store — No Task Details): `{ dateKey: 'YYYY-MM-DD', totalLoggedMinutes: number, productivityMinutes: number, funMinutes: number, wasteMinutes: number, productivityPct: number, funPct: number, wastePct: number, calculatedAt: number }`
    * *Privacy & Simplicity Rule:* Stores **only numeric durations and percentages** per past date—zero raw task titles.
  * `activityCache` & `settings`: Stores learned activity-to-category mappings, last rollup date (`lastRollupDateKey`), and optional Gemini API keys.
* **Step 2.2 — Automatic Pruning & JSON/CSV Backup:** Optionally purge detailed entries older than 48 hours after their `dailySummaries` record is safely committed, keeping Chrome storage ultra-fast, while offering one-click JSON/CSV backup export.
* **Acceptance Criteria:** Entries older than 24 hours automatically disappear from the detailed timeline view, while `dailySummaries` retains exact category percentages for all past days.

---

### Phase 3: Continuous Rolling 24-Hour Timeline & Date/Time Input Engine
**Objective:** Build an intuitive, continuous vertical timeline (not day-segmented) where users log tasks with explicit date and time as they work.

* **Step 3.1 — Date + Time Activity Composer:**
  * Provide a sleek floating or top-docked input bar where the user enters:
    * **Date Picker** (defaults to `Today`, allows selecting `Yesterday` if logging an activity within the past 24 hours across midnight)
    * **Start Time & End Time** (supports quick natural typing like `2:00 PM - 3:00 PM` or native time inputs + quick duration chips `+30m`, `+1h`, `End = Now`)
    * **Activity Description** (e.g., `"watch movie"`, `"build API endpoints"`, `"scroll reels"`)
* **Step 3.2 — Continuous Vertical 24-Hour Timeline UI:**
  * Render a continuous chronological rail spanning exactly `[Now - 24h]` to `[Now]`, dynamically updating the time axis every minute.
  * Clearly display a subtle **12:00 AM Midnight Divider Line** along the continuous rail so cross-midnight schedules remain seamless and intuitive.
  * Highlight unlogged gaps between entries with subtle `"Log gap"` quick-add triggers, and prevent or warn on overlapping time ranges.
* **Step 3.3 — Inline Category Override:** Clicking a timeline node's category pill lets the user switch between `Productivity`, `Fun`, and `Waste`, immediately recalculating percentages and saving the rule locally.
* **Acceptance Criteria:** Users can log activities with date + start/end time, see them appear immediately on the continuous rolling 24-hour timeline, and watch entries older than 24 hours roll off automatically.

---

### Phase 4: Hybrid Gemini AI & Post-12:00 AM Midnight Rollup Engine
**Objective:** Automate activity classification via Gemini and execute the daily percentage rollup on the first app open after 12:00 AM.

* **Step 4.1 — Hybrid Gemini Classifier (`geminiEngine.ts`):**
  * **Primary:** Chrome Built-in AI (`LanguageModel`) classifies each newly added timeline entry instantaneously on-device with zero quota limits.
  * **Fallback:** `@google/genai` (`gemini-3.1-flash-lite`) classifies entries using strict JSON `responseSchema` when local Nano is unavailable.
* **Step 4.2 — Post-12:00 AM First-Open Daily Rollup Trigger (`useMidnightRollup.ts`):**
  * Runs on app mount (`window.focus` and `visibilitychange` listeners also attached so leaving a tab open overnight triggers seamlessly after `00:00`).
  * Checks if `todayDateKey !== settings.lastRollupDateKey`.
  * When triggered for the first time after **12:00 AM**, it queries all `timelineEntries` belonging to the completed previous calendar day (`00:00` – `23:59`), ensures every entry is classified by Gemini, computes exact percentages (`Productivity %`, `Fun %`, `Waste %`), writes the summary to `dailySummaries`, updates `lastRollupDateKey = todayDateKey`, and launches an animated **"Yesterday's Time Breakdown" Morning Recap Card**.
* **Step 4.3 — Zero-Friction Onboarding:** Include a 30-second Google AI Studio free key setup modal + instant **Demo Mode** for browsers without Chrome Built-in AI enabled.
* **Acceptance Criteria:** Opening the site after 12:00 AM automatically calculates yesterday's exact category percentages, saves them to `dailySummaries`, and presents the morning summary card without duplicate runs on subsequent opens that same day.

---

### Phase 5: Dual-Mode Visual Analytics (Live 24h vs. Past-Days Aggregate)
**Objective:** Deliver crisp, SaaS-grade visual charts tailored strictly to what should be visible in each time horizon.

* **Step 5.1 — Live 24-Hour Pulse Analytics (Right Panel):**
  * **Animated SVG Radial Ring:** Displays real-time percentages of **Productivity & Creativity**, **Fun**, and **Waste** across the active rolling 24-hour window (with a toggle between *Logged Time* and *Full 24h Window*).
  * **24-Hour Proportion Strip:** Mini horizontal heat-bar mirroring the continuous 24h timeline.
* **Step 5.2 — Past-Days Aggregate Archive (Category Investment Only):**
  * Displays historical days (`Last 7 Days`, `Last 30 Days`, `All Time`) using stacked percentage bar charts and clean daily summary cards.
  * **Strict Data Boundary:** Past-day cards show **only hours/minutes and percentages per category** (e.g., `Productivity: 62% (6h 12m)`, `Fun: 25% (2h 30m)`, `Waste: 13% (1h 18m)`)—never exposing individual task logs from past days.
* **Acceptance Criteria:** Live view shows detailed rolling 24h tasks + percentages; Past Days view shows strictly category time/percentage investments with zero task text.

---

### Phase 6: SaaS-Level Animations, Micro-Interactions & Polish
**Objective:** Elevate **ChronoPulse** with tactile physics animations, smooth transitions, and keyboard shortcuts.

* **Step 6.1 — Motion Choreography (`motion/react`):**
  * **Spring Number Counters:** Smoothly animate percentage changes (`0% → 64%`) whenever a new activity is logged or recategorized.
  * **Timeline Node Entrance & Exit:** New entries slide onto the rolling 24h timeline with spring physics; entries expiring past 24 hours fade out gracefully.
  * **Morning Rollup Celebration Card:** Smooth modal/banner reveal on the first post-12:00 AM visit showing yesterday's final category percentages.
* **Step 6.2 — AI Shimmer & Keyboard Efficiency:**
  * Gradient shimmer effect on timeline badges while Gemini classifies an entry.
  * Global `Enter` quick-submit in the Date/Time composer and `prefers-reduced-motion` accessibility compliance.
* **Acceptance Criteria:** 60fps fluid transitions, zero layout shift (`CLS = 0`), and responsive dark/light themes.

---

### Phase 7: End-to-End Verification & Static Deployment
**Objective:** Verify rolling 24-hour boundary logic, midnight triggers, and offline Chrome resilience.

* **Step 7.1 — Time-Boundary & Midnight Simulation Tests:** Verify cross-midnight entries (`11:30 PM – 1:15 AM`), confirm entries at `24h + 1m` disappear from the detailed timeline, and test the first-open post-`12:00 AM` rollup trigger across simulated date changes.
* **Step 7.2 — Zero-Backend Production Build:** Bundle as a static web app (`dist/`) or installable Chrome PWA/Extension requiring zero backend servers or login flows.