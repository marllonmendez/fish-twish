import { loadConfig, type Config } from "../config.js";
import { getValidTokens } from "../tokens.js";
import { sendChatMessage } from "../twitch-api.js";
import { localHour } from "../utils.js";

export async function send(config?: Config) {
  config ??= await loadConfig();
  const tokens = await getValidTokens(config);
  const result = await sendChatMessage(tokens, config);

  if (result.isSent) {
    console.log(`✅ Mensagem "${config.message}" enviada para ${result.streamerLogin} às ${localHour()}`);
  } else {
    console.error(`❌ A Twitch recebeu a solicitação, mas não enviou a mensagem: ${result.dropReason ?? "motivo não informado"}`);
  }
}
