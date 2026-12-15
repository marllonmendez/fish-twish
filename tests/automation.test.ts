import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { createAutomation, type AutomationState } from "../src/automation.js";
import type { SendResult } from "../src/twitch-api.js";
import { makeConfig } from "./helpers.js";

const ok: SendResult = { streamerLogin: "streamer", viewerLogin: "viewer", isSent: true };

function setup(send: (count: number) => Promise<SendResult>) {
  let state: Partial<AutomationState> = {};
  const counts: number[] = [];
  const automation = createAutomation(
    makeConfig({ intervalMinutes: 1 }),
    (patch) => {
      state = { ...state, ...patch };
    },
    async (_config, count) => {
      counts.push(count);
      return send(count);
    },
  );
  return { automation, counts, state: () => state };
}

beforeEach(() => {
  mock.method(console, "log", () => {});
  mock.method(console, "error", () => {});
  mock.method(Math, "random", () => 0);
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
});

afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

describe("createAutomation", () => {
  it("sends immediately on start and schedules the next run", async () => {
    const { automation, counts, state } = setup(async () => ok);
    await automation.start();

    assert.deepEqual(counts, [1]);
    assert.equal(state().sentSuccess, 1);
    assert.equal(state().phase, "waiting");
    assert.equal(state().nextRunAt, Date.now() + 60_000);
    automation.stop();
  });

  it("counts drops and exceptions as failures", async () => {
    const results: Array<() => Promise<SendResult>> = [
      async () => ({ ...ok, isSent: false, dropReason: "slow mode" }),
      async () => {
        throw new Error("network down");
      },
    ];
    const { automation, state } = setup((count) => results[count - 1]());

    await automation.start();
    assert.equal(state().sentFail, 1);
    assert.match(String(state().lastResult), /slow mode/);

    assert.equal(await automation.sendNow(), true);
    assert.equal(state().sentFail, 2);
    assert.match(String(state().lastResult), /network down/);
    automation.stop();
  });

  it("runs again when the timer fires", async () => {
    const { automation, counts } = setup(async () => ok);
    await automation.start();
    mock.timers.tick(60_000);
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(counts, [1, 2]);
    automation.stop();
  });

  it("enters cooldown after every tenth attempt", async () => {
    const { automation, state } = setup(async () => ok);
    await automation.start();
    for (let i = 0; i < 9; i++) await automation.sendNow();
    assert.equal(state().attemptCount, 10);
    assert.equal(state().phase, "cooldown");
    automation.stop();
  });

  it("refuses a manual send while another send is in flight", async () => {
    let release!: () => void;
    const { automation } = setup(async (count) => {
      if (count === 2) await new Promise<void>((resolve) => (release = resolve));
      return ok;
    });
    await automation.start();

    const first = automation.sendNow();
    assert.equal(await automation.sendNow(), false);
    release();
    assert.equal(await first, true);
    automation.stop();
  });

  it("stops scheduling after stop()", async () => {
    const { automation, counts, state } = setup(async () => ok);
    await automation.start();
    automation.stop();

    assert.equal(state().phase, "stopped");
    assert.equal(await automation.sendNow(), false);
    mock.timers.tick(10 * 60_000);
    assert.deepEqual(counts, [1]);
  });
});
