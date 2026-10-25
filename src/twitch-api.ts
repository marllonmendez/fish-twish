import type { Config } from "./config.js";
import { parseResponse } from "./http.js";
import type { TokenSet } from "./tokens.js";

export type TwitchUser = { id: string; login: string; display_name: string };

type ChatMessageResult = {
  data: Array<{ message_id: string; is_sent: boolean; drop_reason: { message: string } | null }>;
};

export type SendResult = {
  streamerLogin: string;
  viewerLogin: string;
  isSent: boolean;
  dropReason?: string;
};

const helixHeaders = (tokens: TokenSet, { clientId }: Config) => ({
  Authorization: `Bearer ${tokens.access_token}`,
  "Client-Id": clientId,
});

async function helixGet<T>(endpoint: string, tokens: TokenSet, config: Config) {
  const response = await fetch(`${config.twitchHelixUrl}${endpoint}`, { headers: helixHeaders(tokens, config) });
  return parseResponse<T>(response);
}

export async function getAuthorizedUser(tokens: TokenSet, config: Config): Promise<TwitchUser> {
  const response = await helixGet<{ data: TwitchUser[] }>("/users", tokens, config);
  const user = response.data[0];
  if (!user) throw new Error("Não consegui identificar a conta Twitch autorizada.");
  return user;
}

/** Envia `config.message` no chat do streamer configurado, em nome da conta autorizada. */
export async function sendChatMessage(tokens: TokenSet, config: Config): Promise<SendResult> {
  const [sender, streamer] = await Promise.all([
    getAuthorizedUser(tokens, config),
    helixGet<{ data: TwitchUser[] }>(`/users?login=${encodeURIComponent(config.streamerLogin)}`, tokens, config),
  ]);
  const broadcaster = streamer.data[0];
  if (!broadcaster) throw new Error(`Não encontrei o canal Twitch '${config.streamerLogin}'.`);

  const response = await fetch(`${config.twitchHelixUrl}/chat/messages`, {
    method: "POST",
    headers: { ...helixHeaders(tokens, config), "Content-Type": "application/json" },
    body: JSON.stringify({
      broadcaster_id: broadcaster.id,
      sender_id: sender.id,
      message: config.message,
    }),
  });
  const sent = (await parseResponse<ChatMessageResult>(response)).data[0];

  return {
    streamerLogin: broadcaster.login,
    viewerLogin: sender.login,
    isSent: Boolean(sent?.is_sent),
    dropReason: sent?.drop_reason?.message,
  };
}
