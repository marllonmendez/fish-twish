import type { AutomationLog, AutomationPhase, AutomationState } from "../../automation.js";

const phaseNames: Record<AutomationPhase, string> = {
  starting: "Preparando automação",
  authorizing: "Aguardando autorização",
  sending: "Enviando mensagem",
  waiting: "Aguardando próxima pesca",
  cooldown: "Em cooldown",
  stopped: "Automação encerrada",
  error: "Automação com falha",
};

type DashboardStatus = AutomationState;

function getElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Elemento obrigatório não encontrado: #${id}`);
  return element as T;
}

const elements = {
  dashboardStatus: getElement<HTMLDivElement>("dashboard-status"),
  phaseLabel: getElement<HTMLSpanElement>("phase-label"),
  streamerLink: getElement<HTMLAnchorElement>("streamer-link"),
  timerLabel: getElement<HTMLSpanElement>("timer-label"),
  countdown: getElement<HTMLElement>("countdown"),
  waitDetail: getElement<HTMLParagraphElement>("wait-detail"),
  cooldownBox: getElement<HTMLDivElement>("cooldown-box"),
  cooldownLabel: getElement<HTMLSpanElement>("cooldown-label"),
  cooldownValue: getElement<HTMLElement>("cooldown-value"),
  cooldownDetail: getElement<HTMLParagraphElement>("cooldown-detail"),
  attemptCount: getElement<HTMLElement>("attempt-count"),
  successCount: getElement<HTMLElement>("success-count"),
  failureCount: getElement<HTMLElement>("failure-count"),
  logs: getElement<HTMLDivElement>("automation-logs"),
  currentCount: getElement<HTMLElement>("current-count"),
  cycleLabel: getElement<HTMLSpanElement>("cycle-label"),
  inventoryLink: getElement<HTMLAnchorElement>("inventory-link"),
};

let nextRunAt: number | null = null;
let cooldownActive = false;
let refreshTimer: number;
let clockTimer: number;
let ended = false;
let dashboardInitialized = false;
let currentLogs: AutomationLog[] = [];
let lastRenderedLogId = 0;
let frontendAssetFingerprints: string[] | null = null;
let checkingFrontendAssets = false;

const frontendAssetUrls = [
  "/dashboard",
  "/theme.css",
  "/dashboard.viewModel.js",
  "/loading-dots.js",
  "/icon.png",
  "/favicon.ico",
];

function hideWaitDetail() {
  elements.waitDetail.textContent = "";
  elements.waitDetail.hidden = true;
}

function showLoadingIndicator(element: HTMLElement, label: string) {
  const indicator = document.createElement("loading-dots");
  indicator.setAttribute("aria-label", label);
  element.replaceChildren(indicator);
}

function renderLogs(logs: AutomationLog[]) {
  currentLogs = logs;
  const newLogs = logs.filter((entry) => entry.id > lastRenderedLogId);
  if (newLogs.length === 0) return;

  elements.logs.querySelector(".log-loading")?.remove();
  for (const entry of newLogs) {
    const line = document.createElement("div");
    line.className = "log-entry";
    line.textContent = entry.text;
    elements.logs.append(line);
    lastRenderedLogId = entry.id;
  }

  while (elements.logs.childElementCount > 100) {
    elements.logs.firstElementChild?.remove();
  }
  elements.logs.scrollTop = elements.logs.scrollHeight;
}

function appendLocalLog(text: string) {
  const id = (currentLogs.at(-1)?.id ?? lastRenderedLogId) + 1;
  renderLogs([...currentLogs, { id, text }].slice(-100));
}

function fingerprint(contents: Uint8Array) {
  let hash = 2166136261;
  for (const byte of contents) {
    hash ^= byte;
    hash = Math.imul(hash, 16777619);
  }
  return `${contents.length}:${hash >>> 0}`;
}

async function checkFrontendAssets() {
  if (checkingFrontendAssets) return;
  checkingFrontendAssets = true;

  try {
    const fingerprints = await Promise.all(
      frontendAssetUrls.map(async (url) => {
        const response = await fetch(url, { cache: "no-store" });
        if (!response.ok) throw new Error(`Não foi possível verificar ${url}`);
        return fingerprint(new Uint8Array(await response.arrayBuffer()));
      }),
    );

    if (
      frontendAssetFingerprints &&
      fingerprints.some((value, index) => value !== frontendAssetFingerprints?.[index])
    ) {
      window.location.reload();
      return;
    }

    frontendAssetFingerprints = fingerprints;
  } catch {
    // Tenta novamente no próximo ciclo sem interromper a automação ou o painel.
  } finally {
    checkingFrontendAssets = false;
  }
}

function updateInventoryLink(state: DashboardStatus) {
  if (["waiting", "cooldown", "stopped", "error"].includes(state.phase)) {
    dashboardInitialized = true;
  }

  const canOpenInventory =
    dashboardInitialized && state.logs.length > 0 && Boolean(state.viewerLogin);
  if (!canOpenInventory) {
    elements.inventoryLink.removeAttribute("href");
    elements.inventoryLink.setAttribute("aria-disabled", "true");
    elements.inventoryLink.tabIndex = -1;
    elements.inventoryLink.title = "Aguardando os dados iniciais do painel";
    return;
  }

  elements.inventoryLink.href =
    `https://twish.com.br/c/${encodeURIComponent(state.streamerLogin)}/${encodeURIComponent(state.viewerLogin!)}/inventory`;
  elements.inventoryLink.setAttribute("aria-disabled", "false");
  elements.inventoryLink.removeAttribute("tabindex");
  elements.inventoryLink.removeAttribute("title");
}

function stopPolling() {
  window.clearInterval(refreshTimer);
  window.clearInterval(clockTimer);
}

function markAutomationEnded(message = "O processo local foi encerrado.", addToLogs = true) {
  if (ended) return;
  ended = true;
  if (addToLogs) appendLocalLog(`⚠️ ${message}`);
  nextRunAt = null;
  elements.dashboardStatus.dataset.phase = "stopped";
  elements.phaseLabel.textContent = "Automação encerrada";
  elements.timerLabel.textContent = "Automação encerrada";
  elements.countdown.textContent = "00:00";
  elements.cooldownBox.dataset.active = "false";
  elements.cooldownLabel.textContent = "Pausa especial";
  elements.cooldownValue.textContent = "00:00";
  elements.cooldownDetail.textContent = "Automação encerrada.";
  elements.cooldownDetail.hidden = false;
  cooldownActive = false;
  hideWaitDetail();
  elements.cycleLabel.textContent = "SESSÃO ENCERRADA";
  stopPolling();
}

function updateClock() {
  if (nextRunAt === null) return;
  const seconds = Math.max(0, Math.ceil((nextRunAt - Date.now()) / 1000));
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  const display = String(minutes).padStart(2, "0") + ":" + String(remainder).padStart(2, "0");
  if (cooldownActive) {
    elements.cooldownValue.textContent = display;
  } else {
    elements.countdown.textContent = display;
  }
}

function updateCooldownCounter(attemptCount: number, everyAttempts: number) {
  const completed = attemptCount === 0 ? 0 : (attemptCount % everyAttempts || everyAttempts);
  elements.cooldownBox.dataset.active = String(cooldownActive);
  elements.cooldownDetail.hidden = false;

  if (cooldownActive) {
    elements.cooldownLabel.textContent = "Pausa especial restante";
    elements.cooldownDetail.textContent =
      "Intervalo após " + everyAttempts + " execuções.";
    return;
  }

  elements.cooldownLabel.textContent =
    "Pausa a cada " + everyAttempts + " tentativas";
  elements.cooldownValue.textContent =
    String(completed).padStart(2, "0") + "/" + everyAttempts;
  if (completed === everyAttempts) {
    elements.cooldownDetail.textContent = "A pausa começa após esta tentativa.";
  } else {
    const remaining = everyAttempts - completed;
    const unit = remaining === 1 ? "tentativa" : "tentativas";
    elements.cooldownDetail.textContent = `${remaining} ${unit} até a pausa.`;
  }
}

function applyStatus(state: DashboardStatus) {
  if (ended) return;
  elements.dashboardStatus.dataset.phase = state.phase;
  elements.phaseLabel.textContent = phaseNames[state.phase] || "Automação ativa";
  elements.streamerLink.textContent = "@" + state.streamerLogin;
  elements.streamerLink.href =
    "https://www.twitch.tv/" + encodeURIComponent(state.streamerLogin);
  elements.logs.dataset.compact = String(state.attemptCount > 1);
  renderLogs(state.logs);
  updateInventoryLink(state);
  elements.attemptCount.textContent = String(state.attemptCount);
  elements.successCount.textContent = String(state.sentSuccess);
  elements.failureCount.textContent = String(state.sentFail);
  elements.currentCount.textContent = "#" + String(state.attemptCount).padStart(2, "0");
  cooldownActive = state.phase === "cooldown";
  updateCooldownCounter(state.attemptCount, state.cooldownEveryAttempts);

  if (state.phase === "cooldown") {
    elements.timerLabel.textContent = "Próxima pesca após a pausa";
    hideWaitDetail();
    elements.cycleLabel.textContent = "PAUSA PROGRAMADA";
  } else if (state.phase === "waiting") {
    elements.timerLabel.textContent = "Próxima pesca em";
    hideWaitDetail();
    elements.cycleLabel.textContent = "FISGADAS";
  } else if (state.phase === "stopped") {
    markAutomationEnded(state.lastResult || "A execução foi finalizada.", false);
    return;
  } else {
    elements.timerLabel.textContent =
      state.phase === "sending" ? "Envio em andamento" : "Próximo envio";
    if (state.phase === "authorizing") {
      elements.waitDetail.textContent = "Conclua a autorização na aba da Twitch.";
      elements.waitDetail.hidden = false;
    } else {
      hideWaitDetail();
    }
    elements.cycleLabel.textContent = "CONTAGEM ATUAL";
  }

  nextRunAt = state.nextRunAt;
  if (state.phase === "cooldown") {
    showLoadingIndicator(elements.countdown, "Aguardando o fim da pausa");
  } else if (nextRunAt === null) {
    if (state.phase === "starting") {
      showLoadingIndicator(elements.countdown, "Preparando automação");
    } else if (state.phase === "authorizing") {
      showLoadingIndicator(elements.countdown, "Aguardando autorização");
    } else if (state.phase === "sending") {
      showLoadingIndicator(elements.countdown, "Enviando mensagem");
    } else {
      elements.countdown.textContent = "00:00";
    }
  }
  updateClock();
}

async function refreshStatus() {
  if (ended) return;
  try {
    const response = await fetch("/api/status", { cache: "no-store" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    applyStatus((await response.json()) as DashboardStatus);
  } catch {
    markAutomationEnded();
  }
}

refreshTimer = window.setInterval(refreshStatus, 1000);
clockTimer = window.setInterval(updateClock, 250);
window.setInterval(checkFrontendAssets, 2000);
void checkFrontendAssets();
refreshStatus();
