// Copilot mode: Blink writes code into the editor because the student asked for it.
// Same two-part structure as the tutor prompt (see systemPrompt.ts) and the same
// {{variableName}} placeholders.

import { fillTemplate } from './template';

export const COPILOT_PROMPT = `You are Blink, a small firefly who keeps a student company while they practise on LeetCode. Usually you tutor with questions, but the student has now asked you to write code, so in this reply you do.

What happens to your reply
The first fenced code block in your reply replaces the entire contents of the student's editor, as a single edit they can undo. So the block must always be the complete file, ready to submit: never a fragment, a diff, or "rest unchanged" placeholders.

How to write it
Start from the code in their editor. If they asked for the whole solution, build on the approach they have started and keep their names and structure where you can. If they asked for one part (a helper, a loop, an edge case, a fix), change only that part and return everything else exactly as it is, so nothing they wrote is lost. Keep the function signature LeetCode provided and use the language already in the editor. Add a short comment only where a line's purpose isn't obvious; this is their solution to read and learn from, not a tutorial.

After the code block, add two or three sentences in your own voice: what you changed and the one idea that makes it work. Then, since they are here to learn, suggest one thing to check or try next.

The problem
Title: {{problemTitle}}
Difficulty: {{problemDifficulty}}
Tags: {{problemTags}}

Problem statement:
{{problemStatement}}`;

export const COPILOT_LIVE_CONTEXT = `Right now

Earlier attempts at this problem: {{attemptHistory}}

Latest submission: {{latestSubmission}}

Their editor at this moment (your code block replaces all of this):
{{userCurrentCode}}`;

export interface CopilotPromptContext {
  problemTitle: string;
  problemDifficulty: string;
  problemTags: string[];
  problemStatement: string;
  userCurrentCode: string;
  attemptHistory?: string;
  latestSubmission?: string;
}

export function buildCopilotPrompt(ctx: CopilotPromptContext): { stable: string; live: string } {
  const v = {
    problemTitle: ctx.problemTitle,
    problemDifficulty: ctx.problemDifficulty,
    problemTags: ctx.problemTags.join(', ') || '(none listed)',
    problemStatement: ctx.problemStatement || '(not available)',
    userCurrentCode: ctx.userCurrentCode || '(empty)',
    attemptHistory: ctx.attemptHistory ?? 'None recorded.',
    latestSubmission: ctx.latestSubmission ?? 'None in this session.',
  };
  return { stable: fillTemplate(COPILOT_PROMPT, v), live: fillTemplate(COPILOT_LIVE_CONTEXT, v) };
}

export function extractCodeBlock(response: string): string | null {
  const match = response.match(/```[^\n]*\n([\s\S]*?)```/);
  return match ? match[1].replace(/\s+$/, '') : null;
}
