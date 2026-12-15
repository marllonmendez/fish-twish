import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COOLDOWN_EVERY_ATTEMPTS, formatDuration, getScheduledWait } from "../src/scheduler.js";

describe("getScheduledWait", () => {
  it("uses the interval without jitter when random returns 0", () => {
    assert.deepEqual(getScheduledWait(1, 10, () => 0), { kind: "interval", delayMs: 600_000 });
  });

  it("adds up to two minutes of jitter", () => {
    assert.equal(getScheduledWait(1, 10, () => 1).delayMs, 720_000);
    assert.equal(getScheduledWait(1, 10, () => 0.5).delayMs, 660_000);
  });

  it("flags a cooldown every N attempts, but not at zero", () => {
    assert.equal(getScheduledWait(0, 10, () => 0).kind, "interval");
    assert.equal(getScheduledWait(COOLDOWN_EVERY_ATTEMPTS, 10, () => 0).kind, "cooldown");
    assert.equal(getScheduledWait(COOLDOWN_EVERY_ATTEMPTS + 1, 10, () => 0).kind, "interval");
    assert.equal(getScheduledWait(COOLDOWN_EVERY_ATTEMPTS * 2, 10, () => 0).kind, "cooldown");
  });
});

describe("formatDuration", () => {
  it("formats seconds, minutes and hours", () => {
    assert.equal(formatDuration(0), "0s");
    assert.equal(formatDuration(45_000), "45s");
    assert.equal(formatDuration(65_000), "1min 05s");
    assert.equal(formatDuration(3_725_000), "1h 02min 05s");
  });

  it("rounds to the nearest second", () => {
    assert.equal(formatDuration(1_499), "1s");
    assert.equal(formatDuration(59_600), "1min 00s");
  });
});
