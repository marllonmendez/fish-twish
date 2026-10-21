import { loadConfig } from "../config.js";
import { errorMessage } from "../utils.js";
import { send } from "./send.js";

const MINUTE_MS = 60_000;
const EXTRA_EVERY = 10;
const EXTRA_MINUTES = 1;

export async function dev() {
  const config = await loadConfig();
  const { intervalMinutes } = config;

  let waitCount = 0;
  let timer: NodeJS.Timeout | undefined;

  const nextDelayMinutes = () => {
    waitCount++;
    return waitCount % EXTRA_EVERY === 0 ? intervalMinutes + EXTRA_MINUTES : intervalMinutes;
  };

  const sendOnce = async () => {
    try {
      await send(config);
    } catch (error) {
      console.error(`Falha ao enviar: ${errorMessage(error)}`);
    }
  };

  const scheduleNext = () => {
    const minutes = nextDelayMinutes();
    console.log(`Próximo envio em ${minutes} minuto(s).`);
    timer = setTimeout(async () => {
      await sendOnce();
      scheduleNext();
    }, minutes * MINUTE_MS);
  };

  console.log(`🐟 Pescando...`);
  await sendOnce();
  scheduleNext();

  const stop = () => {
    clearTimeout(timer);
    console.log("🐟 Pesca encerrada.");
    process.exit(0);
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
