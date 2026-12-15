import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { getAuthorizedUser, sendChatMessage } from "../src/twitch-api.js";
import { jsonResponse, makeConfig, makeTokens } from "./helpers.js";

const viewer = { id: "1", login: "viewer", display_name: "Viewer" };
const streamer = { id: "2", login: "streamer", display_name: "Streamer" };

type Call = { url: string; init?: RequestInit };

function mockFetch(handler: (url: string, init?: RequestInit) => Response) {
  const calls: Call[] = [];
  mock.method(globalThis, "fetch", async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    return handler(url, init);
  });
  return calls;
}

afterEach(() => mock.restoreAll());

describe("getAuthorizedUser", () => {
  it("returns the first user and sends auth headers", async () => {
    const calls = mockFetch(() => jsonResponse({ data: [viewer] }));
    assert.deepEqual(await getAuthorizedUser(makeTokens(), makeConfig()), viewer);
    const headers = calls[0].init?.headers as Record<string, string>;
    assert.equal(headers.Authorization, "Bearer access");
    assert.equal(headers["Client-Id"], "client-id");
  });

  it("throws when Twitch returns no user", async () => {
    mockFetch(() => jsonResponse({ data: [] }));
    await assert.rejects(getAuthorizedUser(makeTokens(), makeConfig()), /conta Twitch autorizada/);
  });
});

describe("sendChatMessage", () => {
  const routes = (chat: Response) => (url: string) => {
    if (url.endsWith("/users")) return jsonResponse({ data: [viewer] });
    if (url.includes("/users?login=")) return jsonResponse({ data: [streamer] });
    if (url.endsWith("/chat/messages")) return chat;
    throw new Error(`unexpected URL ${url}`);
  };

  it("posts the configured message to the streamer's chat", async () => {
    const calls = mockFetch(routes(jsonResponse({ data: [{ message_id: "m", is_sent: true, drop_reason: null }] })));
    const result = await sendChatMessage(makeTokens(), makeConfig({ message: "!fish" }));

    assert.deepEqual(result, { streamerLogin: "streamer", viewerLogin: "viewer", isSent: true, dropReason: undefined });
    const post = calls.find((call) => call.url.endsWith("/chat/messages"));
    assert.equal(post?.init?.method, "POST");
    assert.deepEqual(JSON.parse(String(post?.init?.body)), { broadcaster_id: "2", sender_id: "1", message: "!fish" });
  });

  it("encodes the streamer login in the lookup URL", async () => {
    const calls = mockFetch(routes(jsonResponse({ data: [{ message_id: "m", is_sent: true, drop_reason: null }] })));
    await sendChatMessage(makeTokens(), makeConfig({ streamerLogin: "a&b" }));
    assert.ok(calls.some((call) => call.url.endsWith("/users?login=a%26b")));
  });

  it("reports the drop reason when Twitch does not send the message", async () => {
    mockFetch(routes(jsonResponse({ data: [{ message_id: "", is_sent: false, drop_reason: { message: "slow mode" } }] })));
    const result = await sendChatMessage(makeTokens(), makeConfig());
    assert.equal(result.isSent, false);
    assert.equal(result.dropReason, "slow mode");
  });

  it("throws when the streamer does not exist", async () => {
    mockFetch((url) => (url.includes("?login=") ? jsonResponse({ data: [] }) : jsonResponse({ data: [viewer] })));
    await assert.rejects(sendChatMessage(makeTokens(), makeConfig()), /Não encontrei o canal Twitch 'streamer'/);
  });
});
