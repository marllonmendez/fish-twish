import { loadConfig, type Config } from "../config.js";
import { getValidTokens } from "../tokens.js";
import { sendChatMessage } from "../twitch-api.js";
import { localHour } from "../utils.js";

export async function send(config?: Config, count?: number) {
  config ??= await loadConfig();
  const tokens = await getValidTokens(config);
  const result = await sendChatMessage(tokens, config);

  const prefix = count !== undefined ? `[#${count}]` : "";

  if (result.isSent) {
    console.log(`✅ ${prefix} Mensagem "${config.message}" enviada para ${result.streamerLogin} às ${localHour()}`);
  } else {
    console.error(`❌ ${prefix} A Twitch recebeu a solicitação, mas não enviou a mensagem: ${result.dropReason ?? "motivo não informado"}`);
  }

  return result;
}
