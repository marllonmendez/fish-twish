const MINUTE_MS = 60_000;
const MAX_INTERVAL_JITTER_MS = 2 * MINUTE_MS;
export const COOLDOWN_EVERY_ATTEMPTS = 10;

export type ScheduledWait = {
  kind: "interval" | "cooldown";
  delayMs: number;
};

export function getScheduledWait(
  attemptCount: number,
  intervalMinutes: number,
  random = Math.random,
): ScheduledWait {
  const isCooldown =
    attemptCount > 0 && attemptCount % COOLDOWN_EVERY_ATTEMPTS === 0;
  return {
    kind: isCooldown ? "cooldown" : "interval",
    delayMs: intervalMinutes * MINUTE_MS + random() * MAX_INTERVAL_JITTER_MS,
  };
}

export function formatDuration(ms: number) {
  const totalSeconds = Math.round(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, "0")}min ${String(seconds).padStart(2, "0")}s`;
  } else if (minutes > 0) {
    return `${minutes}min ${String(seconds).padStart(2, "0")}s`;
  } else {
    return `${seconds}s`;
  }
}
