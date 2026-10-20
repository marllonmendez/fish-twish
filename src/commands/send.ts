import { loadConfig, type Config } from "../config.js";
import { getValidTokens } from "../tokens.js";
import { sendChatMessage } from "../twitch-api.js";

export async function send(config?: Config) {
  config ??= await loadConfig();
  const tokens = await getValidTokens(config);
  const result = await sendChatMessage(tokens, config);

  if (result.isSent) {
    const time = new Date().toISOString().slice(11, 19);
    console.log(`Mensagem enviada para ${result.streamerLogin}: ${config.message} às ${time}`);
  } else {
    console.error(`A Twitch recebeu a solicitação, mas não enviou a mensagem: ${result.dropReason ?? "motivo não informado"}`);
  }
}
