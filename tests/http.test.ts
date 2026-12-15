import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseResponse } from "../src/http.js";

describe("parseResponse", () => {
  it("returns parsed JSON on success", async () => {
    assert.deepEqual(await parseResponse(new Response('{"ok":true}', { status: 200 })), { ok: true });
  });

  it("returns an empty object for an empty body", async () => {
    assert.deepEqual(await parseResponse(new Response(null, { status: 204 })), {});
  });

  it("uses the API message on errors", async () => {
    const response = new Response('{"message":"invalid token"}', { status: 401, statusText: "Unauthorized" });
    await assert.rejects(parseResponse(response), { message: "401 Unauthorized: invalid token" });
  });

  it("falls back to the HTTP status when the error body is not JSON", async () => {
    const response = new Response("<html>oops</html>", { status: 502, statusText: "Bad Gateway" });
    await assert.rejects(parseResponse(response), { message: "502 Bad Gateway: HTTP 502" });
  });
});
