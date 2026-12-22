import { db } from '@/lib/db/schema';
import type { Difficulty, Submission, SubmissionStatus } from '@/types';

// Deterministic sample history, so every preview load looks the same.

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

const PROBLEMS: [string, string, Difficulty, string[]][] = [
  ['two-sum', 'Two Sum', 'Easy', ['array', 'hash-table']],
  ['valid-parentheses', 'Valid Parentheses', 'Easy', ['string', 'stack']],
  ['merge-two-sorted-lists', 'Merge Two Sorted Lists', 'Easy', ['linked-list', 'recursion']],
  ['best-time-to-buy-and-sell-stock', 'Best Time to Buy and Sell Stock', 'Easy', ['array', 'dynamic-programming']],
  ['binary-search', 'Binary Search', 'Easy', ['array', 'binary-search']],
  ['climbing-stairs', 'Climbing Stairs', 'Easy', ['dynamic-programming', 'math']],
  ['longest-substring-without-repeating-characters', 'Longest Substring Without Repeating Characters', 'Medium', ['hash-table', 'string', 'sliding-window']],
  ['3sum', '3Sum', 'Medium', ['array', 'two-pointers', 'sorting']],
  ['group-anagrams', 'Group Anagrams', 'Medium', ['hash-table', 'string', 'sorting']],
  ['product-of-array-except-self', 'Product of Array Except Self', 'Medium', ['array', 'prefix-sum']],
  ['number-of-islands', 'Number of Islands', 'Medium', ['depth-first-search', 'breadth-first-search', 'matrix']],
  ['coin-change', 'Coin Change', 'Medium', ['dynamic-programming', 'breadth-first-search']],
  ['course-schedule', 'Course Schedule', 'Medium', ['graph', 'topological-sort', 'depth-first-search']],
  ['house-robber', 'House Robber', 'Medium', ['dynamic-programming', 'array']],
  ['lru-cache', 'LRU Cache', 'Medium', ['hash-table', 'linked-list', 'design']],
  ['word-break', 'Word Break', 'Medium', ['dynamic-programming', 'trie', 'string']],
  ['kth-largest-element-in-an-array', 'Kth Largest Element in an Array', 'Medium', ['heap-priority-queue', 'sorting']],
  ['longest-increasing-subsequence', 'Longest Increasing Subsequence', 'Medium', ['dynamic-programming', 'binary-search']],
  ['trapping-rain-water', 'Trapping Rain Water', 'Hard', ['two-pointers', 'dynamic-programming', 'stack']],
  ['median-of-two-sorted-arrays', 'Median of Two Sorted Arrays', 'Hard', ['binary-search', 'divide-and-conquer']],
  ['merge-k-sorted-lists', 'Merge k Sorted Lists', 'Hard', ['linked-list', 'heap-priority-queue']],
  ['edit-distance', 'Edit Distance', 'Hard', ['dynamic-programming', 'string']],
];

const FAILS: SubmissionStatus[] = ['Wrong Answer', 'Wrong Answer', 'Wrong Answer', 'Time Limit Exceeded', 'Runtime Error', 'Compile Error', 'Memory Limit Exceeded'];

export function sampleSubmissions(now: number): Submission[] {
  const rand = rng(7);
  const subs: Submission[] = [];
  let id = 1000;
  const day = 86_400_000;
  for (let d = 300; d >= 0; d--) {
    // Practice gets more regular over time; the last 6 days are a streak.
    const active = d <= 5 || rand() < (d > 150 ? 0.22 : 0.5);
    if (!active) continue;
    const sessions = 1 + Math.floor(rand() * 3);
    for (let s = 0; s < sessions; s++) {
      // New problems appear gradually, so the solved count climbs over the months.
      const unlocked = Math.min(PROBLEMS.length, 3 + Math.floor(((300 - d) / 300) * PROBLEMS.length));
      const [slug, title, difficulty, topicTags] = PROBLEMS[Math.floor(Math.sqrt(rand()) * unlocked)];
      const hard = difficulty === 'Hard' ? 3 : difficulty === 'Medium' ? 1.6 : 0.5;
      const dp = topicTags.includes('dynamic-programming') ? 1.5 : 0;
      const fails = Math.floor(rand() * (hard + dp));
      const hour = rand() < 0.75 ? 19 + Math.floor(rand() * 4) : 7 + Math.floor(rand() * 10);
      const base = new Date(now - d * day);
      base.setHours(hour, Math.floor(rand() * 50), 0, 0);
      let t = Math.min(base.getTime(), now - 60_000 * (sessions - s));
      const language = rand() < 0.8 ? 'python3' : rand() < 0.6 ? 'typescript' : 'cpp';
      for (let f = 0; f < fails; f++) {
        subs.push({ id: String(id++), problemSlug: slug, problemId: id, title, difficulty, topicTags, status: FAILS[Math.floor(rand() * FAILS.length)], language, timestamp: t });
        t += 4 * 60_000;
      }
      if (rand() < (difficulty === 'Hard' ? 0.3 : dp ? 0.5 : 0.85)) {
        subs.push({ id: String(id++), problemSlug: slug, problemId: id, title, difficulty, topicTags, status: 'Accepted', language, timestamp: t, runtime: '52 ms', memory: '17.1 MB' });
      }
    }
  }
  return subs.filter((s) => s.timestamp <= now);
}

export async function seed(scenario: string): Promise<void> {
  await Promise.all([db.submissions.clear(), db.chatSessions.clear(), db.problems.clear()]);
  if (scenario === 'empty' || scenario === 'first-run' || scenario === 'sync-error') return;
  await db.submissions.bulkPut(sampleSubmissions(Date.now()));
  if (scenario === 'loading') {
    // Never resolves: lets you look at the skeleton.
    db.submissions.toArray = (() => new Promise(() => {})) as typeof db.submissions.toArray;
  }
}
