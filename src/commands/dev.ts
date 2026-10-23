import { loadConfig } from "../config.js";
import { errorMessage } from "../utils.js";
import { send } from "./send.js";

const MINUTE_MS = 60_000;
const MAX_JITTER_MS = 2 * MINUTE_MS;

const nextDelayMs = (baseMs: number) => baseMs + Math.random() * MAX_JITTER_MS;

const formatDuration = (ms: number) => {
  const totalSeconds = Math.round(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, "0")}min ${String(seconds).padStart(2, "0")}s`;
  } else if (minutes > 0) {
    return `${minutes}min ${String(seconds).padStart(2, "0")}s`;
  } else {
    return `${seconds}s`;
  }
};

export async function dev() {
  const config = await loadConfig();
  const baseMs = config.intervalMinutes * MINUTE_MS;
  let timer: NodeJS.Timeout | undefined;

  let sentSuccess = 0;
  let sentFail = 0;
  const startedAt = Date.now();

  const sendOnce = async () => {
    try {
      const result = await send(config, sentSuccess + sentFail + 1);
      if (result.isSent) sentSuccess++;
      else sentFail++;
    } catch (error) {
      sentFail++;
      console.error(`Falha ao enviar: ${errorMessage(error)}`);
    }
  };

  const scheduleNext = () => {
    const delayMs = nextDelayMs(baseMs);
    console.log(`⏱️ Próximo envio em ${formatDuration(delayMs)}.\n`);
    timer = setTimeout(async () => {
      await sendOnce();
      scheduleNext();
    }, delayMs);
  };

  console.log(`🐟 Pescando...\n`);
  await sendOnce();
  scheduleNext();

  const stop = () => {
    clearTimeout(timer);
    const totalDuration = formatDuration(Date.now() - startedAt);
    console.log("\n🐟 Pesca encerrada.");
    console.log(`🎣 Fisgadas: ${sentSuccess}`);
    if (sentFail > 0) console.log(`🪤 Iscas perdidas: ${sentFail}`);
    console.log(`⏱️ Duração total: ${totalDuration}`);
    process.exit(0);
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}
