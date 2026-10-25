import type { Config } from "./config.js";
import { formatDuration, getScheduledWait } from "./scheduler.js";
import { errorMessage, localHour } from "./utils.js";
import { send } from "./commands/send.js";

export type AutomationPhase =
  | "starting"
  | "authorizing"
  | "sending"
  | "waiting"
  | "cooldown"
  | "stopped"
  | "error";

export type AutomationState = {
  phase: AutomationPhase;
  message: string;
  streamerLogin: string;
  intervalMinutes: number;
  cooldownEveryAttempts: number;
  attemptCount: number;
  sentSuccess: number;
  sentFail: number;
  nextRunAt: number | null;
  lastResult: string;
};

type StatusUpdate = (patch: Partial<AutomationState>) => void;

export function createAutomation(config: Config, updateStatus: StatusUpdate) {
  let timer: NodeJS.Timeout | undefined;
  let sentSuccess = 0;
  let sentFail = 0;
  let attemptCount = 0;
  let startedAt: number | undefined;
  let running = false;

  const sendOnce = async () => {
    const count = ++attemptCount;
    updateStatus({ phase: "sending", attemptCount: count, nextRunAt: null });

    try {
      const result = await send(config, count);
      if (result.isSent) {
        sentSuccess++;
        updateStatus({
          sentSuccess,
          lastResult: `Mensagem enviada às ${localHour()}.`,
        });
      } else {
        sentFail++;
        updateStatus({
          sentFail,
          lastResult: `A Twitch não enviou a mensagem: ${result.dropReason ?? "motivo não informado"}.`,
        });
      }
    } catch (error) {
      sentFail++;
      updateStatus({ sentFail, lastResult: `Falha ao enviar: ${errorMessage(error)}` });
      console.error(`Falha ao enviar: ${errorMessage(error)}`);
    }
  };

  const scheduleNext = () => {
    if (!running) return;
    const wait = getScheduledWait(attemptCount, config.intervalMinutes);
    const nextRunAt = Date.now() + wait.delayMs;

    if (wait.kind === "cooldown") {
      updateStatus({ phase: "cooldown", nextRunAt });
      console.log(
        `⏸️ Cooldown de ${formatDuration(wait.delayMs)} após ${attemptCount} execuções. 🐟 Aguarde, por favor.\n`,
      );
    } else {
      updateStatus({ phase: "waiting", nextRunAt });
      console.log(`⏱️ Próximo envio em ${formatDuration(wait.delayMs)}.\n`);
    }

    timer = setTimeout(async () => {
      await sendOnce();
      scheduleNext();
    }, wait.delayMs);
  };

  return {
    async start() {
      if (running) return;
      running = true;
      startedAt = Date.now();
      console.log("🐟 Pescando...\n");
      await sendOnce();
      scheduleNext();
    },
    stop() {
      if (!running) return;
      running = false;
      clearTimeout(timer);
      updateStatus({ phase: "stopped", nextRunAt: null, lastResult: "Automação encerrada pelo usuário." });
      console.log("\n🐟 Pesca encerrada.");
      console.log(`🎣 Fisgadas: ${sentSuccess}`);
      if (sentFail > 0) console.log(`🪤 Iscas perdidas: ${sentFail}`);
      console.log(`⏱️ Duração total: ${formatDuration(Date.now() - (startedAt ?? Date.now()))}`);
    },
  };
}
