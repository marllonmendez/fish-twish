import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseEnv } from "../src/config.js";

describe("parseEnv", () => {
  it("reads keys and values, trimming spaces", () => {
    assert.deepEqual(parseEnv("A=1\n  B = two  \n"), { A: "1", B: "two" });
  });

  it("supports CRLF line endings", () => {
    assert.deepEqual(parseEnv("A=1\r\nB=2\r\n"), { A: "1", B: "2" });
  });

  it("strips surrounding quotes", () => {
    assert.deepEqual(parseEnv(`A="hello world"\nB='x'`), { A: "hello world", B: "x" });
  });

  it("keeps empty values and special characters", () => {
    assert.deepEqual(parseEnv("SECRET=\nMSG=$pescar\nURL=http://localhost:8080/callback"), {
      SECRET: "",
      MSG: "$pescar",
      URL: "http://localhost:8080/callback",
    });
  });

  it("ignores comments, blank lines and invalid keys", () => {
    assert.deepEqual(parseEnv("# comment\n\n1BAD=x\nGOOD=y"), { GOOD: "y" });
  });
});
