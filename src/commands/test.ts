import { openBrowser } from "../browser.js";
import type { AutomationLog, AutomationState } from "../automation.js";
import { COOLDOWN_EVERY_ATTEMPTS } from "../scheduler.js";
import { DASHBOARD_URL, startDashboard } from "../screens/dashboard/dashboard.server.js";
import { errorMessage, localHour } from "../utils.js";

const SIMULATION_STEP_MS = 10_000;

export async function test() {
  let running = true;
  let sending = false;
  let timer: NodeJS.Timeout | undefined;
  let attemptCount = 0;
  let sentSuccess = 0;
  let logs: AutomationLog[] = [
    { id: 1, text: "🧪 Simulação de pesca..." },
  ];
  let nextLogId = 2;
  let updateStatus: (patch: Partial<AutomationState>) => void = () => {};

  const appendLog = (text: string) => {
    logs.push({ id: nextLogId++, text });
    updateStatus({ logs });
    console.log(text);
  };

  const scheduleNext = (logCountdown = true) => {
    if (!running) return;

    const cooldown = attemptCount > 0 && attemptCount % COOLDOWN_EVERY_ATTEMPTS === 0;
    const phase = cooldown ? "cooldown" : "waiting";
    const nextRunAt = Date.now() + SIMULATION_STEP_MS;
    updateStatus({ phase, nextRunAt });
    if (logCountdown) {
      appendLog("⏱️ Próxima pesca simulada em 10s.");
      console.log();
    }

    timer = setTimeout(() => {
      timer = undefined;
      startSimulatedSend();
    }, SIMULATION_STEP_MS);
  };

  const startSimulatedSend = () => {
    if (!running || sending) return false;
    clearTimeout(timer);
    timer = undefined;
    sending = true;
    const count = ++attemptCount;
    updateStatus({ phase: "sending", attemptCount: count, nextRunAt: null });

    timer = setTimeout(() => {
      timer = undefined;
      sending = false;
      if (!running) return;

      sentSuccess++;
      const completedAt = localHour();
      appendLog(`✅ [#${count}] Ciclo simulado concluído às ${completedAt}.`);
      updateStatus({
        sentSuccess,
        lastResult: "Ciclo simulado concluído; nenhuma mensagem foi enviada.",
      });
      scheduleNext();
    }, SIMULATION_STEP_MS);

    return true;
  };

  const dashboard = await startDashboard(
    {
      phase: "waiting",
      streamerLogin: "simulation",
      viewerLogin: null,
      intervalMinutes: 1,
      cooldownEveryAttempts: COOLDOWN_EVERY_ATTEMPTS,
      attemptCount,
      sentSuccess,
      sentFail: 0,
      nextRunAt: Date.now() + SIMULATION_STEP_MS,
      lastResult: "Simulação em andamento.",
      logs,
      simulation: true,
    },
    async () => startSimulatedSend(),
  );
  updateStatus = dashboard.update;

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    running = false;
    clearTimeout(timer);
    timer = undefined;
    sending = false;
    dashboard.update({
      phase: "stopped",
      nextRunAt: null,
      lastResult: "Modo de simulação encerrado.",
    });
    try {
      await dashboard.close();
    } catch (error) {
      console.error(`Falha ao encerrar o painel: ${errorMessage(error)}`);
    }
  };

  process.once("SIGINT", () => void stop());
  process.once("SIGTERM", () => void stop());

  console.log("🧪 Simulação de pesca...\n");
  console.log(`Painel de demonstração: ${dashboard.url}`);
  console.log();
  openBrowser(dashboard.url);
  scheduleNext(false);
}
