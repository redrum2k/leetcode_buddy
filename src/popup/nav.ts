/** Sends the LeetCode tab in front to the problem, or opens one if there is none. */
export async function goToProblem(slug: string): Promise<void> {
  const url = `https://leetcode.com/problems/${slug}/`;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  // `url` is only readable for LeetCode tabs, so any other tab is left alone.
  if (tab?.id !== undefined && tab.url?.startsWith('https://leetcode.com/')) {
    await chrome.tabs.update(tab.id, { url });
  } else {
    await chrome.tabs.create({ url });
  }
}
