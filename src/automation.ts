import type { Config } from "./config.js";
import { formatDuration, getScheduledWait } from "./scheduler.js";
import { errorMessage, localHour } from "./utils.js";
import { send as defaultSend } from "./commands/send.js";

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
  streamerLogin: string;
  viewerLogin: string | null;
  intervalMinutes: number;
  cooldownEveryAttempts: number;
  attemptCount: number;
  sentSuccess: number;
  sentFail: number;
  nextRunAt: number | null;
  lastResult: string;
  logs: AutomationLog[];
  simulation?: boolean;
};

export type AutomationLog = { id: number; text: string };

type StatusUpdate = (patch: Partial<AutomationState>) => void;

type SendFn = (config: Config, count: number) => ReturnType<typeof defaultSend>;

export function createAutomation(config: Config, updateStatus: StatusUpdate, send: SendFn = defaultSend) {
  let timer: NodeJS.Timeout | undefined;
  let sentSuccess = 0;
  let sentFail = 0;
  let attemptCount = 0;
  let startedAt: number | undefined;
  let running = false;
  let sending = false;
  let logs: AutomationLog[] = [];
  let nextLogId = 1;

  const appendLog = (text: string, isError = false) => {
    logs.push({ id: nextLogId++, text });
    updateStatus({ logs });
    if (isError) console.error(text);
    else console.log(text);
  };

  const sendOnce = async () => {
    if (sending) return false;
    sending = true;
    const count = ++attemptCount;
    updateStatus({ phase: "sending", attemptCount: count, nextRunAt: null });

    try {
      const result = await send(config, count);
      if (result.isSent) {
        sentSuccess++;
        const sentAt = localHour();
        appendLog(`✅ [#${count}] Mensagem enviada às ${sentAt}`);
        updateStatus({
          sentSuccess,
          lastResult: `Mensagem enviada às ${sentAt}.`,
          viewerLogin: config.twitchUser ?? result.viewerLogin,
        });
      } else {
        sentFail++;
        const reason = result.dropReason ?? "motivo não informado";
        appendLog(`❌ [#${count}] A Twitch não enviou a mensagem: ${reason}.`, true);
        updateStatus({
          sentFail,
          lastResult: `A Twitch não enviou a mensagem: ${reason}.`,
          viewerLogin: config.twitchUser ?? result.viewerLogin,
        });
      }
    } catch (error) {
      sentFail++;
      const message = `Falha ao enviar: ${errorMessage(error)}`;
      appendLog(`❌ [#${count}] ${message}`, true);
      updateStatus({ sentFail, lastResult: message, viewerLogin: config.twitchUser ?? null });
    } finally {
      sending = false;
    }
    return true;
  };

  const scheduleNext = () => {
    if (!running) return;
    const wait = getScheduledWait(attemptCount, config.intervalMinutes);
    const nextRunAt = Date.now() + wait.delayMs;

    if (wait.kind === "cooldown") {
      updateStatus({ phase: "cooldown", nextRunAt });
      appendLog(`⏸️ Cooldown de ${formatDuration(wait.delayMs)} após ${attemptCount} execuções.`);
    } else {
      updateStatus({ phase: "waiting", nextRunAt });
      appendLog(`⏱️ Próximo envio em ${formatDuration(wait.delayMs)}.`);
    }
    console.log();

    clearTimeout(timer);
    timer = setTimeout(async () => {
      timer = undefined;
      await sendOnce();
      scheduleNext();
    }, wait.delayMs);
  };

  return {
    async start() {
      if (running) return;
      running = true;
      startedAt = Date.now();
      appendLog("🐟 Pescando...");
      console.log();
      await sendOnce();
      scheduleNext();
    },
    async sendNow() {
      if (!running || sending) return false;
      clearTimeout(timer);
      timer = undefined;
      await sendOnce();
      scheduleNext();
      return true;
    },
    stop() {
      if (!running) return;
      running = false;
      clearTimeout(timer);
      updateStatus({ phase: "stopped", nextRunAt: null, lastResult: "Automação encerrada pelo usuário." });
      console.log();
      appendLog("🐟 Pesca encerrada.");
      appendLog(`🎣 Fisgadas: ${sentSuccess}`);
      if (sentFail > 0) appendLog(`🪤 Iscas perdidas: ${sentFail}`);
      appendLog(`⏱️ Duração total: ${formatDuration(Date.now() - (startedAt ?? Date.now()))}`);
    },
  };
}
