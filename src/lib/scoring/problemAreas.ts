import type { Submission, Difficulty } from '@/types';

export interface ProblemArea {
  topic: string;
  painScore: number;
  failedSubmissions: Submission[];
  uniqueProblemsFailed: number;
  /** All submissions in the topic, accepted or not. */
  totalSubmissions: number;
  /** Share of the topic's submissions that failed, 0 to 1: how hard it is for you. */
  failRate: number;
}

const PAIN_WEIGHTS: Record<Difficulty, number> = {
  Easy: 3,
  Medium: 2,
  Hard: 1,
};

export function computeProblemAreas(submissions: Submission[]): ProblemArea[] {
  const failed = submissions.filter((s) => s.status !== 'Accepted');

  const byTopic = new Map<
    string,
    { painScore: number; submissions: Submission[]; problemSlugs: Set<string> }
  >();

  for (const sub of failed) {
    const weight = PAIN_WEIGHTS[sub.difficulty] ?? 1;
    for (const tag of sub.topicTags) {
      if (!byTopic.has(tag)) {
        byTopic.set(tag, { painScore: 0, submissions: [], problemSlugs: new Set() });
      }
      const entry = byTopic.get(tag)!;
      entry.painScore += weight;
      entry.submissions.push(sub);
      entry.problemSlugs.add(sub.problemSlug);
    }
  }

  const totalByTopic = new Map<string, number>();
  for (const sub of submissions) {
    for (const tag of sub.topicTags) totalByTopic.set(tag, (totalByTopic.get(tag) ?? 0) + 1);
  }

  return Array.from(byTopic.entries())
    .map(([topic, data]) => {
      const totalSubmissions = totalByTopic.get(topic) ?? data.submissions.length;
      return {
        topic,
        painScore: data.painScore,
        failedSubmissions: data.submissions,
        uniqueProblemsFailed: data.problemSlugs.size,
        totalSubmissions,
        failRate: data.submissions.length / totalSubmissions,
      };
    })
    .sort((a, b) => b.painScore - a.painScore);
}
