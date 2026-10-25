import { loadConfig } from "../config.js";
import { openBrowser } from "../browser.js";
import { createAutomation } from "../automation.js";
import { COOLDOWN_EVERY_ATTEMPTS } from "../scheduler.js";
import { DASHBOARD_URL, startDashboard } from "../screens/dashboard/dashboard.server.js";
import { errorMessage } from "../utils.js";
import { hasSavedTokens } from "../tokens.js";
import { auth } from "./auth.js";

export async function dev() {
  const config = await loadConfig();
  const hasTokens = await hasSavedTokens();
  const callbackPort = Number(new URL(config.redirectUri).port || 80);
  const authenticateBeforeDashboard = !hasTokens && callbackPort === 3000;

  if (authenticateBeforeDashboard) {
    console.log(`⚠️ O painel ficará disponível em ${DASHBOARD_URL} após a autorização.\n`);
    await auth({ config, dashboardUrl: DASHBOARD_URL });
  }

  let sendNow = async () => false;
  const dashboard = await startDashboard({
    phase: "starting",
    streamerLogin: config.streamerLogin,
    viewerLogin: config.twitchUser ?? null,
    intervalMinutes: config.intervalMinutes,
    cooldownEveryAttempts: COOLDOWN_EVERY_ATTEMPTS,
    attemptCount: 0,
    sentSuccess: 0,
    sentFail: 0,
    nextRunAt: null,
    lastResult: "Aguardando o primeiro envio.",
    logs: [],
  }, () => sendNow());
  const automation = createAutomation(config, dashboard.update);
  sendNow = () => automation.sendNow();
  let stopping = false;

  const stop = async () => {
    if (stopping) return;
    stopping = true;
    dashboard.update({ phase: "stopped", nextRunAt: null, lastResult: "Automação encerrada pelo usuário." });
    automation.stop();
    try {
      await dashboard.close();
    } catch (error) {
      console.error(`Falha ao encerrar o painel: ${errorMessage(error)}`);
    }
    process.exit(0);
  };

  process.once("SIGINT", () => void stop());
  process.once("SIGTERM", () => void stop());

  try {
    if (hasTokens) {
      console.log(`🚀 Painel da automação: ${dashboard.url}\n`);
      openBrowser(dashboard.url);
    } else {
      console.log(`🚀 Painel da automação: ${dashboard.url}\n`);
      if (!authenticateBeforeDashboard) {
        await auth({ config, dashboardUrl: dashboard.url });
      }
    }

    await automation.start();
  } catch (error) {
    dashboard.update({ phase: "error", nextRunAt: null, lastResult: errorMessage(error) });
    await dashboard.close();
    throw error;
  }
}
