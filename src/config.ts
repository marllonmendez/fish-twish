import { readFile } from "node:fs/promises";
import { ENV_PATH } from "./paths.js";

export type Config = {
  clientId: string;
  clientSecret: string;
  streamerLogin: string;
  twitchUser: string | undefined;
  redirectUri: string;
  scope: string;
  twitchIdUrl: string;
  twitchHelixUrl: string;
  message: string;
  intervalMinutes: number;
};

const REQUIRED_KEYS = [
  "TWITCH_CLIENT_ID",
  "TWITCH_CLIENT_SECRET",
  "TWITCH_STREAMER_LOGIN",
  "TWITCH_REDIRECT_URI",
  "TWITCH_SCOPE",
  "TWITCH_ID_URL",
  "TWITCH_HELIX_URL",
] as const;

export function parseEnv(contents: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of contents.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (match) values[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
  }
  return values;
}

export async function loadConfig(): Promise<Config> {
  let fileEnv: Record<string, string>;
  try {
    fileEnv = parseEnv(await readFile(ENV_PATH, "utf8"));
  } catch {
    throw new Error("Arquivo .env não encontrado. Copie .env.example para .env e preencha o Client Secret.");
  }

  // Variáveis de ambiente do processo têm prioridade sobre o .env.
  const get = (key: string) => process.env[key] || fileEnv[key];

  const missing = REQUIRED_KEYS.filter((key) => !get(key));
  if (missing.length > 0) throw new Error(`Preencha no .env: ${missing.join(", ")}.`);

  const intervalMinutes = Number(get("TWITCH_INTERVAL_MINUTES") || "10");
  if (!Number.isFinite(intervalMinutes) || intervalMinutes <= 0) {
    throw new Error("TWITCH_INTERVAL_MINUTES precisa ser um número maior que zero.");
  }

  return {
    clientId: get("TWITCH_CLIENT_ID")!,
    clientSecret: get("TWITCH_CLIENT_SECRET")!,
    streamerLogin: get("TWITCH_STREAMER_LOGIN")!,
    twitchUser: get("TWITCH_USER")?.trim().toLowerCase() || undefined,
    redirectUri: get("TWITCH_REDIRECT_URI")!,
    scope: get("TWITCH_SCOPE")!,
    twitchIdUrl: get("TWITCH_ID_URL")!,
    twitchHelixUrl: get("TWITCH_HELIX_URL")!,
    message: get("TWITCH_MESSAGE") || "$pescar",
    intervalMinutes,
  };
}
