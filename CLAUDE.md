# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
pnpm install          # install dependencies
pnpm dev              # dev server with HMR (load project root as unpacked extension)
pnpm build            # production build → dist/
pnpm test             # run unit tests (vitest)
pnpm test:watch       # vitest in watch mode
pnpm typecheck        # tsc --noEmit
pnpm preview:dev      # dev-only preview of panel + companion with mocked chrome.* (http://127.0.0.1:5199)
pnpm gen-icons        # redraw public/icons/*.png (only if the character changes)

# Run a single test file
pnpm test src/lib/__tests__/problemAreas.test.ts
```

To load in Chrome: enable Developer mode at `chrome://extensions`, then **Load unpacked** → select `dist/`.

## Architecture

This is a Chrome Extension (Manifest V3) with three execution contexts:

| Context | Entry | Notes |
|---|---|---|
| Background SW | `src/background/index.ts` | Single file — all message routing, backfill, AI streaming, Monaco read/write |
| Content script | `src/content/index.ts` + `widget.ts` | Blink the companion in a Shadow DOM, **no React**; detects URL/plan changes, reads verdicts |
| Side panel | `src/popup/main.tsx` | React 18 app (Chrome Side Panel; the folder is still called `popup`): tabs Stats / Review / Weak spots / Solved, chat view, settings |

There is no separate chat window any more; chat lives in the side panel (`src/popup/components/ChatView.tsx`).

**The companion (Blink)** lives in `src/companion/`: `art.ts` (`blinkSvg(mood)` SVG strings + `BLINK_CSS`) and `mood.ts` (pure reducer: `CompanionEvent` → `Mood`). Both the page widget and the panel (`src/popup/ui.tsx` `Blink`, `hooks/useCompanion.ts`) use them. Moods come only from real events (problem, verdict, ai, sync, streak, idle/activity), never from timers or randomness. Keep the content script free of React and heavy imports.

**Cross-context communication** uses typed helpers in `src/lib/messaging/`. All one-shot message types are defined in `src/lib/messaging/types.ts` as the `AppMessage` union. The chat uses a separate long-lived `chrome.runtime.Port` named `ai-chat` for streaming — its messages (`INIT`, `SEND` (optional `hintLevel`), `SEND_COPILOT`, `NEW_CONVERSATION` inbound; `SESSION`, `AI_CHUNK`, `AI_DONE`, `AI_ERROR`, `CODE_WRITTEN`, `CODE_WRITE_FAILED` outbound) are **not** part of the `AppMessage` union and are handled in the `onConnect` listener in `src/background/index.ts`.

**Data layer:**
- `src/lib/db/schema.ts` — Dexie (IndexedDB) with tables: `submissions`, `problems`, `studyPlans`, `chatSessions`
- `src/lib/db/repos.ts` — all DB read/write operations
- `chrome.storage.local` — lightweight prefs: `username`, `selectedModuleSlug` (manually pinned plan), `activePlanSlug` (auto-detected from URL), `lastBackfill`, `backfillInProgress`, `anthropicApiKey`, `selectedModel`, `companionPosition`, theme prefs
- `chrome.storage.session` — caches `currentProblemContext`, `currentTabId` and `latestVerdict` so the service worker can re-hydrate them after being terminated and restarted

**Data flow:**
1. On install → background calls `runBackfill()`: walks all submission pages, then fetches `questionData` metadata for each unique slug and merges into full `Submission` records
   When the panel opens more than 10 minutes after the last sync it asks for a quiet catch-up (`POPUP_TRIGGER_BACKFILL` with `catchUp: true`): newest pages only, stopping at the first page with nothing new (`src/lib/sync.ts`). Same throttling.
   A `chrome.alarms` alarm (`nightly-sync`) runs the same catch-up just after local midnight and sets the next one each time it fires.
2. `webRequest.onCompleted` watches `/submissions/detail/*/check/` → notifies content script → content script fetches the same check URL to read the verdict, shows it on Blink, and sends `CONTENT_SUBMISSION_DETECTED` (with `result`) → background stores the submission, remembers `latestVerdict`, and sends `BG_COMPANION_EVENT` to the panel
3. Content script sends `CONTENT_PROBLEM_CONTEXT` with the problem title, statement, tags, and current editor code whenever the user visits a problem page

**AI integration** (`src/background/index.ts` → `streamAIResponseWithPrompt`):
- Calls `https://api.anthropic.com/v1/messages` directly from the service worker (requires `anthropic-dangerous-direct-browser-access: true` header)
- System prompt is two text blocks: a stable block with `cache_control` (prompt caching) and a live block (code, learner context)
- Thinking is adaptive on current models and counts toward `max_tokens`; requests set `output_config.effort`. Do not send `thinking: {type: 'disabled'}` or sampling parameters
- Streams SSE chunks back to the panel via the `ai-chat` port; API and stream errors are turned into plain messages in `src/lib/ai/errors.ts`
- Two modes: tutor (`SEND`) reads the editor fresh on every message and gets the learner's weak topics, earlier attempts and latest verdict; write-code (`SEND_COPILOT`) always returns the complete file and applies it as one undoable Monaco edit (`executeEdits` between `pushUndoStop`s — never `setValue`)
- The tutor offers code by ending a reply with the marker `[[offer-code]]`; the panel turns it into buttons. There is no regex guessing of intent

## Key Files

- `src/types/index.ts` — canonical source of all shared types (`Submission`, `Problem`, `StudyPlan`, `ChatSession`, `ProblemContext`, `UserPrefs`, etc.)
- `src/lib/ai/models.ts` — **the only place** model IDs and the default live; `resolveModel` / `migrateStoredModel` handle retired stored selections
- `src/lib/ai/systemPrompt.ts` — **user-editable** tutor prompt (Blink's voice, hint ladder); keep the `{{variableName}}` template structure stable
- `src/lib/ai/copilotPrompt.ts` — write-code prompt; `extractCodeBlock` pulls the file out of the reply
- `src/lib/ai/learnerContext.ts` — hint ladder levels and the learner/attempt/verdict text given to the tutor
- `src/lib/stats/activity.ts` — pure activity stats: streaks, calendar, solved over time, attempts before Accepted, verdicts, languages, topic progress, trend, practice times
- `src/lib/review/queue.ts` — `computeReviewQueue()`: the Review tab. Derived from submissions only (no stored state): failed problems return the next day, solved ones after 3/7/21/60 days, re-solving moves them along. The tab's Solved button sends `POPUP_CHECK_SUBMISSIONS` (answered with `BG_SYNC_RESULT` after a catch-up) and re-reads the queue; Open problem steers the active LeetCode tab with `chrome.tabs.update`
- `src/lib/sync.ts` — catch-up sync helpers and the nightly sync time
- `src/lib/scoring/problemAreas.ts` — `computeProblemAreas()`: aggregates failed submissions by topic tag with difficulty-weighted pain scores (Easy=3, Medium=2, Hard=1)
- `src/lib/scoring/similarProblems.ts` — `getSimilarProblems()`: identifies unsolved/failed problems similar to a given slug
- `src/lib/studyPlans/data.ts` — hardcoded problem slug lists for study plans (used for instant progress calculation without a network request)
- `src/lib/graphql/queries.ts` — all LeetCode GraphQL queries (user profile, submission list, problem metadata, study plan detail)
- `src/popup/index.css` — design tokens for dark / light / high-contrast, bundled Nunito, motion classes (all disabled under `prefers-reduced-motion`)
- `src/popup/ui.tsx`, `src/popup/components/charts.tsx` — shared panel pieces (`Blink`, `Count`, `EmptyState`, `Skeleton`) and the small SVG/CSS charts
- `src/popup/hooks/usePrefs.ts` — reads/writes `chrome.storage.local` prefs and re-renders on storage changes
- `src/popup/hooks/useStats.ts` — aggregates `Stats` from Dexie + active plan; accepts a `refreshKey` to force a reload
- `dev/` — the preview workbench (`dev/preview/mockChrome.ts`, `seed.ts`, `main.tsx`); never imported by the extension build

## Path Alias

`@` maps to `src/` (configured in `vite.config.ts` and `tsconfig.json`).

## Tests

Unit tests live in `src/lib/__tests__/` and cover the pure logic: `computeProblemAreas`, `getSimilarProblems`, activity stats, companion mood logic, model list/migration, and prompt/error helpers. Vitest runs in jsdom environment (see `vitest.config.ts`). There are no tests for React components or the extension contexts — check those in `pnpm preview:dev` and in real Chrome. New aggregation goes in pure functions under `src/lib/` with tests.

## Constraints

- **Backfill throttling**: 300 ms between submission pages; 100 ms per 5 problem metadata fetches — do not remove these.
- **Side panel**: clicking Blink sends `CONTENT_OPEN_POPUP`, and the background calls `chrome.sidePanel.open`; the toolbar icon opens it via `setPanelBehavior`.
- **No remote code, fonts or analytics**; no new host permissions. The API key stays in `chrome.storage.local`.
- **Accessibility**: keep keyboard access, visible focus, high-contrast mode and reduced-motion support working when changing UI.
- **MV3 service worker**: message handlers must return synchronously. Async work is always wrapped in `void (async () => { ... })()`.
- Adding a new `AppMessage` type requires updating both `src/lib/messaging/types.ts` (the union) and `src/background/index.ts` (the `addMessageListener` handler). Chat-port messages only need `src/background/index.ts` updated.
- **`selectedModuleSlug` vs `activePlanSlug`**: `selectedModuleSlug` is the user's explicit manual pin; `activePlanSlug` is auto-detected from the LeetCode URL. The background uses `selectedModuleSlug ?? activePlanSlug` when answering `POPUP_GET_STATUS`.
