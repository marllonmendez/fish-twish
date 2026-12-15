import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { AutomationState } from "../src/automation.js";
import { startDashboard, type Dashboard } from "../src/screens/dashboard/dashboard.server.js";

const baseState: AutomationState = {
  phase: "waiting",
  streamerLogin: "streamer",
  viewerLogin: "viewer",
  intervalMinutes: 10,
  cooldownEveryAttempts: 10,
  attemptCount: 0,
  sentSuccess: 0,
  sentFail: 0,
  nextRunAt: null,
  lastResult: "",
  logs: [],
};

describe("dashboard server", () => {
  let dashboard: Dashboard;
  let origin: string;
  let accept = true;
  let sendCalls = 0;

  before(async () => {
    dashboard = await startDashboard(
      baseState,
      async () => {
        sendCalls++;
        return accept;
      },
      0,
    );
    origin = new URL(dashboard.url).origin;
  });

  after(() => dashboard.close());

  it("serves the dashboard page with a strict CSP", async () => {
    const response = await fetch(dashboard.url);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-security-policy") ?? "", /default-src 'none'/);
    assert.match(await response.text(), /<html/i);
  });

  it("redirects / to /dashboard", async () => {
    const response = await fetch(`${origin}/`, { redirect: "manual" });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("location"), "/dashboard");
  });

  it("returns 404 for unknown paths and 405 for other methods", async () => {
    assert.equal((await fetch(`${origin}/nope`)).status, 404);
    assert.equal((await fetch(`${origin}/api/status`, { method: "PUT" })).status, 405);
  });

  it("reflects state updates in /api/status, keeping only the last 100 logs", async () => {
    const logs = Array.from({ length: 150 }, (_, index) => ({ id: index + 1, text: `log ${index + 1}` }));
    dashboard.update({ sentSuccess: 3, logs });

    const body = await (await fetch(`${origin}/api/status`)).json();
    assert.equal(body.sentSuccess, 3);
    assert.equal(body.logs.length, 100);
    assert.equal(body.logs[0].id, 51);
  });

  it("keeps a countdown log together with the log before it", async () => {
    const logs = Array.from({ length: 101 }, (_, index) => ({ id: index + 1, text: `log ${index + 1}` }));
    logs[1].text = "⏱️ Próximo envio em 10min";
    dashboard.update({ logs });

    const body = await (await fetch(`${origin}/api/status`)).json();
    assert.equal(body.logs[0].id, 1);
  });

  it("paginates older logs with /api/logs", async () => {
    const logs = Array.from({ length: 30 }, (_, index) => ({ id: index + 1, text: `log ${index + 1}` }));
    dashboard.update({ logs });

    const body = await (await fetch(`${origin}/api/logs?beforeId=21&limit=5`)).json();
    assert.deepEqual(
      body.logs.map((log: { id: number }) => log.id),
      [16, 17, 18, 19, 20],
    );
    assert.equal(body.hasMore, true);
  });

  it("rejects invalid log cursors", async () => {
    assert.equal((await fetch(`${origin}/api/logs`)).status, 400);
    assert.equal((await fetch(`${origin}/api/logs?beforeId=abc`)).status, 400);
    assert.equal((await fetch(`${origin}/api/logs?beforeId=5&limit=0`)).status, 400);
  });

  it("blocks /api/fish-now from another origin", async () => {
    const before = sendCalls;
    const response = await fetch(`${origin}/api/fish-now`, { method: "POST", headers: { Origin: "http://evil.test" } });
    assert.equal(response.status, 403);
    assert.equal(sendCalls, before);
  });

  it("accepts /api/fish-now from the dashboard origin", async () => {
    accept = true;
    const response = await fetch(`${origin}/api/fish-now`, { method: "POST", headers: { Origin: origin } });
    assert.equal(response.status, 202);
  });

  it("returns 409 when a send is already running", async () => {
    accept = false;
    const response = await fetch(`${origin}/api/fish-now`, { method: "POST", headers: { Origin: origin } });
    assert.equal(response.status, 409);
  });
});
