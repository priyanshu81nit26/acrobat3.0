const WORDS_PER_MINUTE = 200;

/**
 * Estimate reading time in whole minutes for a block of text.
 * Always returns at least 1 so the UI never shows "0 min read".
 */
export function estimateReadTime(text = "") {
  const words = String(text).trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}
