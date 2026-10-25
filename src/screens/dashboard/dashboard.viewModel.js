const phaseNames = {
  starting: "Preparando automação",
  authorizing: "Aguardando autorização",
  sending: "Enviando mensagem",
  waiting: "Aguardando próxima pesca",
  cooldown: "Em cooldown",
  stopped: "Automação encerrada",
  error: "Automação com falha",
};

const elements = Object.fromEntries(
  [
    "dashboard-status",
    "phase-label",
    "streamer-link",
    "timer-label",
    "countdown",
    "wait-detail",
    "cooldown-box",
    "cooldown-label",
    "cooldown-value",
    "cooldown-detail",
    "attempt-count",
    "success-count",
    "failure-count",
    "message-value",
    "last-result",
    "current-count",
    "cycle-label",
  ].map((id) => [id, document.getElementById(id)]),
);

let nextRunAt = null;
let cooldownActive = false;
let refreshTimer;
let clockTimer;
let ended = false;

function hideWaitDetail() {
  elements["wait-detail"].textContent = "";
  elements["wait-detail"].hidden = true;
}

function stopPolling() {
  window.clearInterval(refreshTimer);
  window.clearInterval(clockTimer);
}

function markAutomationEnded(message = "O processo local foi encerrado.") {
  if (ended) return;
  ended = true;
  nextRunAt = null;
  elements["dashboard-status"].dataset.phase = "stopped";
  elements["phase-label"].textContent = "Automação encerrada";
  elements["timer-label"].textContent = "Automação encerrada";
  elements.countdown.textContent = "—:——";
  elements["cooldown-box"].dataset.active = "false";
  elements["cooldown-label"].textContent = "Pausa especial";
  elements["cooldown-value"].textContent = "—:——";
  elements["cooldown-detail"].textContent = "Automação encerrada.";
  cooldownActive = false;
  hideWaitDetail();
  elements["cycle-label"].textContent = "SESSÃO ENCERRADA";
  elements["last-result"].textContent = message;
  stopPolling();
}

function updateClock() {
  if (nextRunAt === null) return;
  const seconds = Math.max(0, Math.ceil((nextRunAt - Date.now()) / 1000));
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  const display = String(minutes).padStart(2, "0") + ":" + String(remainder).padStart(2, "0");
  elements.countdown.textContent = display;
  if (cooldownActive) elements["cooldown-value"].textContent = display;
}

function updateCooldownCounter(attemptCount, everyAttempts) {
  const completed = attemptCount === 0 ? 0 : (attemptCount % everyAttempts || everyAttempts);
  elements["cooldown-box"].dataset.active = String(cooldownActive);

  if (cooldownActive) {
    elements["cooldown-label"].textContent = "Pausa especial restante";
    elements["cooldown-detail"].textContent =
      "Intervalo após " + everyAttempts + " execuções.";
    return;
  }

  elements["cooldown-label"].textContent =
    "Pausa a cada " + everyAttempts + " tentativas";
  elements["cooldown-value"].textContent =
    String(completed).padStart(2, "0") + "/" + everyAttempts;
  if (completed === everyAttempts) {
    elements["cooldown-detail"].textContent = "A pausa começa após esta tentativa.";
  } else {
    const remaining = everyAttempts - completed;
    const unit = remaining === 1 ? "tentativa" : "tentativas";
    elements["cooldown-detail"].textContent = `${remaining} ${unit} até a pausa.`;
  }
}

function applyStatus(state) {
  if (ended) return;
  elements["dashboard-status"].dataset.phase = state.phase;
  elements["phase-label"].textContent = phaseNames[state.phase] || "Automação ativa";
  elements["streamer-link"].textContent = "@" + state.streamerLogin;
  elements["streamer-link"].href =
    "https://www.twitch.tv/" + encodeURIComponent(state.streamerLogin);
  elements["attempt-count"].textContent = state.attemptCount;
  elements["success-count"].textContent = state.sentSuccess;
  elements["failure-count"].textContent = state.sentFail;
  elements["message-value"].textContent = state.message;
  elements["last-result"].textContent = state.lastResult || "Aguardando o primeiro envio.";
  elements["current-count"].textContent = "#" + String(state.attemptCount).padStart(2, "0");
  cooldownActive = state.phase === "cooldown";
  updateCooldownCounter(state.attemptCount, state.cooldownEveryAttempts);

  if (state.phase === "cooldown") {
    elements["timer-label"].textContent = "Próxima pesca após a pausa";
    hideWaitDetail();
    elements["cycle-label"].textContent = "PAUSA PROGRAMADA";
  } else if (state.phase === "waiting") {
    elements["timer-label"].textContent = "Próxima pesca em";
    hideWaitDetail();
    elements["cycle-label"].textContent = "INTERVALO NORMAL";
  } else if (state.phase === "stopped") {
    markAutomationEnded(state.lastResult || "A execução foi finalizada.");
    return;
  } else {
    elements["timer-label"].textContent =
      state.phase === "sending" ? "Envio em andamento" : "Próximo envio";
    if (state.phase === "authorizing") {
      elements["wait-detail"].textContent = "Conclua a autorização na aba da Twitch.";
      elements["wait-detail"].hidden = false;
    } else {
      hideWaitDetail();
    }
    elements["cycle-label"].textContent = "CONTAGEM ATUAL";
  }

  nextRunAt = state.nextRunAt;
  if (nextRunAt === null) {
    elements.countdown.textContent = state.phase === "sending" ? "•••" : "—:——";
  }
  updateClock();
}

async function refreshStatus() {
  if (ended) return;
  try {
    const response = await fetch("/api/status", { cache: "no-store" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    applyStatus(await response.json());
  } catch {
    markAutomationEnded();
  }
}

refreshTimer = window.setInterval(refreshStatus, 1000);
clockTimer = window.setInterval(updateClock, 250);
refreshStatus();
