import { loadConfig } from "../config.js";
import { errorMessage } from "../utils.js";
import { send } from "./send.js";

export async function dev() {
  const config = await loadConfig();
  let sending = false;

  const sendOnce = async () => {
    if (sending) {
      console.warn("Envio anterior ainda está em andamento; esta execução será ignorada.");
      return;
    }
    sending = true;
    try {
      await send(config);
    } catch (error) {
      console.error(`Falha ao enviar: ${errorMessage(error)}`);
    } finally {
      sending = false;
    }
  };

  console.log(`Envio periódico ativado: mensagem imediata e depois a cada ${config.intervalMinutes} minuto(s).`);
  await sendOnce();
  const timer = setInterval(() => void sendOnce(), config.intervalMinutes * 60_000);

  const stop = () => {
    clearInterval(timer);
    console.log("Automação encerrada.");
    process.exit(0);
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
