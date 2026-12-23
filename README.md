# LeetCode Buddy

A Chrome extension (Manifest V3) that keeps your LeetCode history on your own computer, shows where you struggle, and gives you a tutor that knows the problem you are on. Its face is **Blink**, a small firefly who sits on LeetCode pages and reacts to what actually happens: a new problem, an Accepted, a wrong answer, a streak.

Everything stays local. Submissions are stored in IndexedDB in your browser. The only outside service is the Anthropic API, called with your own key, and only when you chat.

## What it does

- **Blink on the page.** A 56px companion in the corner of every LeetCode page. Click it (or the toolbar icon) to open the side panel. Drag it anywhere, or focus it and use the arrow keys; it remembers its place. It perks up on a new problem, celebrates Accepted, encourages after a failed submission, thinks while the tutor is answering, and dozes after five minutes without activity.
- **Stats.** Practice streak and a 17-week calendar, the last 30 days compared with the 30 before, solved problems by difficulty and over time, study plan progress, how submissions end (Accepted, wrong answer, time limit and so on), how many failed submissions came before the first Accepted, when you practise, and languages.
- **Review.** Problems that took you more than one try come back: unsolved ones the next day, solved ones after 3, 7, 21 and 60 days. It works as a queue: one problem is up next, with how late it is and how many times you failed it. **Open problem** sends your LeetCode tab there; **Solved** checks LeetCode for a new Accepted before moving it along.
- **Weak spots.** Topics ranked by a pain score built from failed submissions (a failed Easy counts 3, Medium 2, Hard 1), with a bar for the share of your submissions in the topic that failed, how many of the problems you tried you have solved, and similar problems to practise.
- **Solved.** A searchable list of what you have solved.
- **Tutor.** Chat with Blink about the problem on the page. Blink reads your current editor code with every message, knows your weak topics, your earlier attempts on this problem and your latest verdict, and asks questions rather than handing over answers. A hint button climbs a three-step ladder: a nudge, then the approach, then pseudocode. "Write it for me" is a separate, explicit action that writes a complete solution into the editor as one edit you can undo with Ctrl/Cmd+Z.
- **Themes.** Dark, light and high-contrast, three text sizes, full keyboard access, and no motion when your system asks for reduced motion.

### What the stats do not show

LeetCode does not give the extension this data, so it is left out rather than guessed:

- Time spent per problem (only submission times are known).
- Run clicks (only submissions are recorded).
- Runtime and memory percentiles for past submissions.
- Progress against all problems in a topic (only problems you have tried are known).

## Build and load

Needs Node.js 18 or later and pnpm.

```bash
pnpm install
pnpm build
```

Then in Chrome:

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and choose the `dist/` folder.
4. Sign in to leetcode.com, open any problem, and click Blink or the toolbar icon. The first sync starts on install. After that the panel catches up when you open it, and once a night just after midnight (while Chrome is running; if it was closed, on the next start).
5. For the tutor, open Settings (the gear in the panel) and paste an Anthropic API key. It is stored in `chrome.storage.local` on this computer.

For development with hot reload, run `pnpm dev` and load the project root as the unpacked extension.

## Preview without Chrome

```bash
pnpm preview:dev
```

Opens a dev-only workbench at `http://127.0.0.1:5199` with a mocked `chrome.*` API and sample data: the side panel in every scenario (data, empty, first run, loading, sync error, no API key, AI error), theme and text size, Blink in all eight moods on light and dark, and a stand-in LeetCode page with the real page widget. Buttons send companion events so you can watch each reaction. Add `&still=1` to a panel URL to freeze motion for screenshots. None of this is part of the extension build.

## Checks

```bash
pnpm typecheck
pnpm test
pnpm build
```

Unit tests live in `src/lib/__tests__/` and cover the pure logic: pain scores, similar problems, activity stats (streaks, calendar, attempts, verdicts, trends), Blink's mood logic, the model list and migration, and the prompt and error helpers. There are no tests for React components or the extension contexts; use the preview page and real Chrome for those.

`pnpm gen-icons` redraws the toolbar icons in `public/icons/` (only needed if the character changes).

## How it is built

| Context | Entry | Job |
|---|---|---|
| Background service worker | `src/background/index.ts` | Sync from LeetCode's GraphQL API, message routing, Anthropic streaming, reading and writing the Monaco editor |
| Content script | `src/content/index.ts`, `widget.ts` | Blink on the page, in a Shadow DOM, without React; problem and verdict detection |
| Side panel | `src/popup/main.tsx` | React 18 app: Stats, Review, Weak spots, Solved, chat, settings |

- `src/companion/` holds Blink: `art.ts` (SVG and motion) and `mood.ts` (a pure reducer from real events to moods), shared by the page widget and the panel.
- `src/lib/stats/activity.ts` and `src/lib/scoring/` hold the statistics as pure functions.
- `src/lib/ai/` holds the model list (`models.ts`, one source of truth), the tutor and write-code prompts, the learner context given to the tutor, and API error messages.
- `src/lib/messaging/types.ts` defines every one-shot message between contexts. The chat streams over a long-lived port named `ai-chat`.
- Data lives in IndexedDB through Dexie (`src/lib/db/`); small preferences live in `chrome.storage.local`.

How a submission flows: `webRequest` sees LeetCode's check request finish, the content script reads the verdict from the same endpoint, Blink reacts on the page, and the background stores the submission and tells the panel.

## Notes

- Sync is throttled on purpose: 300 ms between submission pages and 100 ms per 5 problem lookups.
- The font (Nunito) is bundled with the extension; nothing is loaded from a CDN.
- Permissions: `storage`, `webRequest`, `scripting`, `sidePanel`, `windows`, `alarms` (the nightly sync), and host access to `leetcode.com` and `api.anthropic.com`.
