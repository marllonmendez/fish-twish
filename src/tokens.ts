import { readFile, writeFile } from "node:fs/promises";
import type { Config } from "./config.js";
import { parseResponse } from "./http.js";
import { TOKENS_PATH } from "./paths.js";

export type TokenSet = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  scope: string[];
  token_type: string;
};

const requestToken = async (params: Record<string, string>, { twitchIdUrl }: Config) =>
  parseResponse<TokenSet>(
    await fetch(`${twitchIdUrl}/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params),
    }),
  );

export async function saveTokens(tokens: TokenSet) {
  await writeFile(TOKENS_PATH, `${JSON.stringify(tokens, null, 2)}\n`, { mode: 0o600 });
}

export async function hasSavedTokens() {
  try {
    const tokens = JSON.parse(await readFile(TOKENS_PATH, "utf8")) as Partial<TokenSet> | null;
    return Boolean(tokens?.access_token && tokens?.refresh_token);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT" || error instanceof SyntaxError) return false;
    throw error;
  }
}

async function loadTokens(): Promise<TokenSet> {
  try {
    return JSON.parse(await readFile(TOKENS_PATH, "utf8")) as TokenSet;
  } catch {
    throw new Error("Tokens ainda não encontrados. Execute npm run auth primeiro.");
  }
}

export function exchangeCode(code: string, config: Config) {
  return requestToken(
    {
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: config.redirectUri,
    },
    config,
  );
}

async function refreshTokens(oldTokens: TokenSet, config: Config) {
  const tokens = await requestToken(
    {
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: "refresh_token",
      refresh_token: oldTokens.refresh_token,
    },
    config,
  );
  await saveTokens(tokens);
  return tokens;
}

async function validateToken(tokens: TokenSet, { twitchIdUrl }: Config) {
  const response = await fetch(`${twitchIdUrl}/validate`, {
    headers: { Authorization: `OAuth ${tokens.access_token}` },
  });
  return response.status;
}

/** Carrega os tokens salvos e os renova caso a Twitch os recuse (401). */
export async function getValidTokens(config: Config): Promise<TokenSet> {
  let tokens = await loadTokens();
  let status = await validateToken(tokens, config);

  if (status === 401) {
    tokens = await refreshTokens(tokens, config);
    status = await validateToken(tokens, config);
  }
  if (status !== 200) {
    throw new Error(`Falha ao validar token Twitch: HTTP ${status}. Execute npm run auth novamente se necessário.`);
  }
  return tokens;
}
