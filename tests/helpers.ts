import type { Config } from "../src/config.js";
import type { TokenSet } from "../src/tokens.js";

export const makeConfig = (overrides: Partial<Config> = {}): Config => ({
  clientId: "client-id",
  clientSecret: "client-secret",
  streamerLogin: "streamer",
  twitchUser: undefined,
  redirectUri: "http://localhost:8080/callback",
  scope: "user:write:chat",
  twitchIdUrl: "https://id.example.test/oauth2",
  twitchHelixUrl: "https://api.example.test/helix",
  message: "$pescar",
  intervalMinutes: 10,
  ...overrides,
});

export const makeTokens = (overrides: Partial<TokenSet> = {}): TokenSet => ({
  access_token: "access",
  refresh_token: "refresh",
  expires_in: 3600,
  scope: ["user:write:chat"],
  token_type: "bearer",
  ...overrides,
});

export const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
