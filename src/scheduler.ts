const MINUTE_MS = 60_000;
const MAX_INTERVAL_JITTER_MS = 2 * MINUTE_MS;
export const COOLDOWN_EVERY_ATTEMPTS = 10;
const MIN_COOLDOWN_MS = MINUTE_MS;

export type ScheduledWait = {
  kind: "interval" | "cooldown";
  delayMs: number;
};

/** Chooses the normal interval or a cooldown after every ten attempts. */
export function getScheduledWait(
  attemptCount: number,
  intervalMinutes: number,
  random = Math.random,
): ScheduledWait {
  const isCooldown =
    attemptCount > 0 && attemptCount % COOLDOWN_EVERY_ATTEMPTS === 0;

  if (isCooldown) {
    // Keep the upper bound in whole minutes, rounding half intervals down.
    // For intervals under two minutes, use a one-minute cooldown as the minimum.
    const maxCooldownMinutes = Math.max(1, Math.floor(intervalMinutes / 2));
    const maxCooldownMs = maxCooldownMinutes * MINUTE_MS;
    return {
      kind: "cooldown",
      delayMs:
        MIN_COOLDOWN_MS + random() * (maxCooldownMs - MIN_COOLDOWN_MS),
    };
  }

  return {
    kind: "interval",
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
