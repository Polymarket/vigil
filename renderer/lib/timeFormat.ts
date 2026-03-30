/**
 * Returns a human-friendly relative time string.
 * "now" if < 1 min, "5 min ago" if < 1 hour, "2h ago" if < 24h,
 * otherwise a locale time like "6:34 PM".
 */
export function relativeTime(timestamp: number): string {
  const now = Date.now();
  const diffMs = now - timestamp;
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHr = Math.floor(diffMin / 60);

  if (diffMin < 1) return "now";
  if (diffMin < 60) return `${diffMin} min ago`;
  if (diffHr < 24) return `${diffHr}h ago`;

  return new Date(timestamp).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Formats the duration between two timestamps as "M:SS".
 * If endMs is omitted, uses Date.now() (for live timers).
 */
export function formatDuration(startMs: number, endMs?: number): string {
  const elapsed = (endMs ?? Date.now()) - startMs;
  const totalSec = Math.max(0, Math.floor(elapsed / 1000));
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
