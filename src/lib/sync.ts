// Sync used to run only on install and when "Sync now" was pressed, so anything
// submitted where the extension was not watching (the phone app, another
// browser, a tab opened before the extension loaded) never reached the stats,
// and the calendar and streak showed days as missed. A catch-up fetches only
// the newest pages, and stops at the first page that holds nothing new.

/** How long after the last sync the panel asks for a catch-up when it opens. */
export const CATCH_UP_AFTER_MS = 10 * 60 * 1000;

export function catchUpDue(lastSync: number | null, now: number): boolean {
  return lastSync !== null && now - lastSync >= CATCH_UP_AFTER_MS;
}

/**
 * Splits one page of submissions (newest first) into the ones not stored yet,
 * and says whether to stop: a page with nothing new means the rest is stored.
 */
export function takeUnknown<T extends { id: string }>(
  page: T[],
  knownIds: ReadonlySet<string>,
): { fresh: T[]; reachedKnown: boolean } {
  const fresh = page.filter((s) => !knownIds.has(s.id));
  return { fresh, reachedKnown: fresh.length === 0 };
}

/**
 * The next local midnight, plus a few minutes so the day has clearly turned.
 * Built from calendar fields rather than by adding 24 h, so it stays at
 * midnight across daylight-saving changes.
 */
export function nextNightlySync(now: number): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 5, 0, 0).getTime();
}
