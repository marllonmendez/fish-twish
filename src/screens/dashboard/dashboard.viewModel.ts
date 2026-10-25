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

const logIconPrefixes = ["✅", "❌", "🧪", "🐟", "⏱️", "⏸️", "⚠️", "🎣", "🪤"];
const hiddenLogMessages = new Set(["🧪 Simulação de pesca...", "🐟 Pescando..."]);

type DashboardStatus = AutomationState;

function getElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Elemento obrigatório não encontrado: #${id}`);
  return element as T;
}

const elements = {
  dashboardStatus: getElement<HTMLDivElement>("dashboard-status"),
  editionLabel: getElement<HTMLSpanElement>("edition-label"),
  phaseLabel: getElement<HTMLSpanElement>("phase-label"),
  channelDescriptionLabel: getElement<HTMLSpanElement>("channel-description-label"),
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
  successLabel: getElement<HTMLSpanElement>("success-label"),
  failureCount: getElement<HTMLElement>("failure-count"),
  logs: getElement<HTMLDivElement>("automation-logs"),
  currentCount: getElement<HTMLElement>("current-count"),
  inventoryLink: getElement<HTMLAnchorElement>("inventory-link"),
  fishNowButton: getElement<HTMLButtonElement>("fish-now-button"),
  fishNowLabel: getElement<HTMLSpanElement>("fish-now-label"),
};

let nextRunAt: number | null = null;
let cooldownActive = false;
let refreshTimer: number;
let clockTimer: number;
let ended = false;
let dashboardInitialized = false;
let manualRequestPending = false;
let manualActionError: string | null = null;
let currentLogs: AutomationLog[] = [];
let lastRenderedLogId = 0;
let firstRenderedLogId: number | null = null;
let currentLogCycle: HTMLDivElement | null = null;
let historyHasMore = true;
let loadingOlderLogs = false;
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

function fitLogCycles() {
  const cycles = Array.from(elements.logs.children) as HTMLDivElement[];
  if (cycles.length === 0) return;

  const styles = getComputedStyle(elements.logs);
  const gap = Number.parseFloat(styles.rowGap || styles.gap) || 0;
  const latestTwoCycles = cycles.slice(-2);
  const totalHeight = (visibleCycles: HTMLDivElement[]) =>
    visibleCycles.reduce((height, cycle) => height + cycle.getBoundingClientRect().height, 0) +
    Math.max(0, visibleCycles.length - 1) * gap;

  elements.logs.style.height = `${totalHeight(latestTwoCycles)}px`;
}

function resizeLogCycles() {
  const followsLatest =
    elements.logs.scrollHeight - elements.logs.scrollTop - elements.logs.clientHeight <= 8;
  fitLogCycles();
  if (followsLatest) {
    requestAnimationFrame(() => {
      elements.logs.scrollTop = elements.logs.scrollHeight;
    });
  }
}

function createLogEntry(entry: AutomationLog) {
  const line = document.createElement("div");
  line.className = "log-entry";
  const icon = logIconPrefixes.find((prefix) => entry.text.startsWith(prefix));
  if (icon) {
    const iconElement = document.createElement("span");
    iconElement.className = "log-icon";
    iconElement.setAttribute("aria-hidden", "true");
    iconElement.textContent = icon;
    const message = document.createElement("span");
    message.className = "log-text";
    message.textContent = entry.text.slice(icon.length).trimStart();
    line.append(iconElement, message);
  } else {
    line.textContent = entry.text;
  }
  return line;
}

function renderLogs(logs: AutomationLog[], placement: "append" | "prepend" = "append") {
  const followsLatest =
    elements.logs.scrollHeight - elements.logs.scrollTop - elements.logs.clientHeight <= 8;
  const previousScrollHeight = elements.logs.scrollHeight;
  const previousScrollTop = elements.logs.scrollTop;
  const newLogs = placement === "append"
    ? logs.filter((entry) => entry.id > lastRenderedLogId)
    : logs.filter((entry) => firstRenderedLogId === null || entry.id < firstRenderedLogId);
  if (newLogs.length === 0) return;
  currentLogs = placement === "append"
    ? [...currentLogs, ...newLogs]
    : [...newLogs, ...currentLogs];

  elements.logs.querySelector(".log-loading")?.remove();
  const newCycles: HTMLDivElement[] = [];
  let appendCycle = currentLogCycle;
  let prependCycle: HTMLDivElement | null = null;
  for (const entry of newLogs) {
    if (firstRenderedLogId === null || entry.id < firstRenderedLogId) {
      firstRenderedLogId = entry.id;
    }
    if (placement === "append") lastRenderedLogId = Math.max(lastRenderedLogId, entry.id);

    if (hiddenLogMessages.has(entry.text)) {
      continue;
    }

    const isCycleContinuation = entry.text.startsWith("⏱") || entry.text.startsWith("⏸");
    let cycle: HTMLDivElement | null;
    if (placement === "append") {
      if (!isCycleContinuation || !appendCycle) {
        appendCycle = document.createElement("div");
        appendCycle.className = "log-cycle";
        newCycles.push(appendCycle);
      }
      cycle = appendCycle;
    } else {
      if (!isCycleContinuation || !prependCycle) {
        prependCycle = document.createElement("div");
        prependCycle.className = "log-cycle";
        newCycles.push(prependCycle);
      }
      cycle = prependCycle;
    }
    cycle.append(createLogEntry(entry));
  }

  if (placement === "append") {
    currentLogCycle = appendCycle;
    elements.logs.append(...newCycles);
  } else {
    elements.logs.prepend(...newCycles);
  }
  fitLogCycles();
  if (placement === "prepend") {
    requestAnimationFrame(() => {
      elements.logs.style.scrollBehavior = "auto";
      elements.logs.scrollTop = previousScrollTop + elements.logs.scrollHeight - previousScrollHeight;
      requestAnimationFrame(() => elements.logs.style.removeProperty("scroll-behavior"));
    });
  } else if (followsLatest) {
    requestAnimationFrame(() => {
      elements.logs.scrollTop = elements.logs.scrollHeight;
    });
  }
}

function appendLocalLog(text: string) {
  const id = (currentLogs.at(-1)?.id ?? lastRenderedLogId) + 1;
  renderLogs([{ id, text }]);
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

function updateFishNowButton(state: DashboardStatus) {
  const canSendNow = dashboardInitialized && ["waiting", "cooldown"].includes(state.phase);
  const isSending = manualRequestPending || state.phase === "sending";
  elements.fishNowButton.disabled = manualRequestPending || !canSendNow;
  elements.fishNowLabel.textContent = isSending ? "Enviando..." : "Pescar agora";
  if (isSending) elements.fishNowButton.setAttribute("aria-busy", "true");
  else elements.fishNowButton.removeAttribute("aria-busy");
}

function stopPolling() {
  window.clearInterval(refreshTimer);
  window.clearInterval(clockTimer);
}

function markAutomationEnded(message = "O processo local foi encerrado.", addToLogs = true) {
  if (ended) return;
  ended = true;
  if (addToLogs) appendLocalLog(`⚠️ ${message}`);
  elements.fishNowButton.disabled = true;
  elements.fishNowLabel.textContent = "Pescar agora";
  elements.fishNowButton.removeAttribute("aria-busy");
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
  if (state.simulation) {
    elements.editionLabel.textContent = "SIMULAÇÃO LOCAL · SEM ENVIO";
    elements.channelDescriptionLabel.textContent = "Ambiente de teste:";
    elements.streamerLink.textContent = "prévia local";
    elements.streamerLink.removeAttribute("href");
    elements.streamerLink.removeAttribute("target");
    elements.streamerLink.removeAttribute("rel");
    elements.successLabel.textContent = "Simuladas";
  } else {
    elements.editionLabel.textContent = "PAINEL DE PESCA · LIVE";
    elements.channelDescriptionLabel.textContent = "Canal monitorado:";
    elements.streamerLink.textContent = "@" + state.streamerLogin;
    elements.streamerLink.href =
      "https://www.twitch.tv/" + encodeURIComponent(state.streamerLogin);
    elements.streamerLink.target = "_blank";
    elements.streamerLink.rel = "noopener noreferrer";
    elements.successLabel.textContent = "Enviadas";
  }
  renderLogs(state.logs);
  updateInventoryLink(state);
  updateFishNowButton(state);
  elements.attemptCount.textContent = String(state.attemptCount);
  elements.successCount.textContent = String(state.sentSuccess);
  elements.failureCount.textContent = String(state.sentFail);
  elements.currentCount.textContent = "#" + String(state.attemptCount).padStart(2, "0");
  cooldownActive = state.phase === "cooldown";
  updateCooldownCounter(state.attemptCount, state.cooldownEveryAttempts);

  if (state.phase === "cooldown") {
    elements.timerLabel.textContent = "Próxima pesca após a pausa";
    hideWaitDetail();
  } else if (state.phase === "waiting") {
    elements.timerLabel.textContent = "Próxima pesca em";
    hideWaitDetail();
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
  }

  if (manualActionError) {
    elements.waitDetail.textContent = manualActionError;
    elements.waitDetail.hidden = false;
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

async function loadOlderLogs() {
  if (loadingOlderLogs || !historyHasMore || firstRenderedLogId === null) return;
  loadingOlderLogs = true;
  try {
    const response = await fetch(
      `/api/logs?beforeId=${firstRenderedLogId}&limit=100`,
      { cache: "no-store" },
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const page = await response.json() as { logs: AutomationLog[]; hasMore: boolean };
    historyHasMore = page.hasMore;
    if (page.logs.length > 0) renderLogs(page.logs, "prepend");
  } catch {
    // A próxima tentativa de rolagem tenta buscar este trecho novamente.
  } finally {
    loadingOlderLogs = false;
  }
}

async function sendFishNow() {
  if (manualRequestPending || ended || elements.fishNowButton.disabled) return;
  manualRequestPending = true;
  manualActionError = null;
  elements.fishNowButton.disabled = true;
  elements.fishNowLabel.textContent = "Enviando...";
  elements.fishNowButton.setAttribute("aria-busy", "true");
  nextRunAt = null;
  cooldownActive = false;
  elements.dashboardStatus.dataset.phase = "sending";
  elements.phaseLabel.textContent = phaseNames.sending;
  elements.timerLabel.textContent = "Envio em andamento";
  elements.cooldownBox.dataset.active = "false";
  hideWaitDetail();
  showLoadingIndicator(elements.countdown, "Enviando mensagem");

  let actionError: string | null = null;
  try {
    const response = await fetch("/api/fish-now", { method: "POST" });
    const payload = await response.json().catch(() => ({})) as { message?: string };
    if (!response.ok) {
      throw new Error(payload.message || `HTTP ${response.status}`);
    }
  } catch (error) {
    actionError = `Pesca manual não iniciada: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    manualRequestPending = false;
    manualActionError = actionError;
    await refreshStatus();
  }
}

elements.fishNowButton.addEventListener("click", () => void sendFishNow());
elements.logs.addEventListener("scroll", () => {
  if (elements.logs.scrollTop <= 4) void loadOlderLogs();
}, { passive: true });
window.addEventListener("resize", resizeLogCycles);
refreshTimer = window.setInterval(refreshStatus, 1000);
clockTimer = window.setInterval(updateClock, 250);
window.setInterval(checkFrontendAssets, 2000);
void checkFrontendAssets();
refreshStatus();
