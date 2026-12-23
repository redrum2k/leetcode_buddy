import type { ProblemContext } from '@/types';

// What the content script can read depends on which tab of the problem page is
// open. The Description tab has the title, difficulty, statement and tags; the
// Solutions, Editorial and Submissions tabs have none of them, and a solution
// post even puts its own title first in the browser tab title
// ("<post title> - Two Sum - LeetCode"). These helpers keep a post's title from
// being taken for the problem's, and keep what was read from the Description tab.

/** The problem's name from the browser tab title, or null if it has none. */
export function titleFromDocumentTitle(documentTitle: string): string | null {
  const withoutSite = documentTitle.replace(/\s+-\s+LeetCode\s*$/, '');
  if (withoutSite === documentTitle) return null;
  // The problem's name is the last part; anything before it is a post's title.
  const parts = withoutSite.split(/\s+-\s+/);
  return parts[parts.length - 1].trim() || null;
}

export function titleFromSlug(slug: string): string {
  return slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** What was read from the page just now. `null` means "not on this tab". */
export interface PageReading {
  slug: string;
  /** Title from the Description tab's heading. */
  headingTitle: string | null;
  documentTitle: string;
  difficulty: ProblemContext['difficulty'] | null;
  statement: string;
  topicTags: string[];
  currentCode?: string;
}

/**
 * Builds the context to send. Anything the current tab does not show is taken
 * from the last context for the same problem instead of being blanked.
 */
export function buildProblemContext(reading: PageReading, previous: ProblemContext | null): ProblemContext {
  const known = previous && previous.slug === reading.slug ? previous : null;
  return {
    slug: reading.slug,
    title:
      reading.headingTitle ??
      known?.title ??
      titleFromDocumentTitle(reading.documentTitle) ??
      titleFromSlug(reading.slug),
    difficulty: reading.difficulty ?? known?.difficulty ?? 'Medium',
    statement: reading.statement || known?.statement || '',
    topicTags: reading.topicTags.length > 0 ? reading.topicTags : (known?.topicTags ?? []),
    currentCode: reading.currentCode,
  };
}
