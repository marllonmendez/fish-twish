import { loadConfig } from "../config.js";
import { errorMessage } from "../utils.js";
import { send } from "./send.js";

const MINUTE_MS = 60_000;
const MAX_JITTER_MS = 2 * MINUTE_MS;

const nextDelayMs = (baseMs: number) => baseMs + Math.random() * MAX_JITTER_MS;

const formatDuration = (ms: number) => {
  const totalSeconds = Math.round(ms / 1000);
  return `${Math.floor(totalSeconds / 60)}min ${String(totalSeconds % 60).padStart(2, "0")}s`;
};

export async function dev() {
  const config = await loadConfig();
  const baseMs = config.intervalMinutes * MINUTE_MS;
  let timer: NodeJS.Timeout | undefined;

  const sendOnce = async () => {
    try {
      await send(config);
    } catch (error) {
      console.error(`Falha ao enviar: ${errorMessage(error)}`);
    }
  };

  const scheduleNext = () => {
    const delayMs = nextDelayMs(baseMs);
    console.log(`Próximo envio em ${formatDuration(delayMs)}.`);
    timer = setTimeout(async () => {
      await sendOnce();
      scheduleNext();
    }, delayMs);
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
