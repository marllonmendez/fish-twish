import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as ts from "typescript";

const SCREENS_DIR = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.dirname(SCREENS_DIR);
const AUTH_SCREEN_DIR = path.join(SCREENS_DIR, "auth");
const DASHBOARD_SCREEN_DIR = path.join(SCREENS_DIR, "dashboard");

const readAuthScreen = (name: string) => readFile(path.join(AUTH_SCREEN_DIR, name));
const readTheme = () => readFile(path.join(SRC_DIR, "theme", "index.css"));
const readDashboardScreen = (name: string) => readFile(path.join(DASHBOARD_SCREEN_DIR, name));
const readFavicon = () => readFile(path.join(SRC_DIR, "assets", "favicon.ico"));
const readFishIcon = () => readFile(path.join(SRC_DIR, "assets", "icon.png"));

export type DashboardAsset = "css" | "script" | "loading-script" | "icon" | "fish-icon";

function transpileBrowserScript(source: string) {
  return ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
    },
  }).outputText;
}

export async function loadAuthStyles() {
  return (await readTheme()).toString("utf8");
}

export async function loadDashboardAsset(asset: DashboardAsset) {
  switch (asset) {
    case "css":
      return (await readTheme()).toString("utf8");
    case "script":
      return transpileBrowserScript(
        (await readDashboardScreen("dashboard.viewModel.ts")).toString("utf8"),
      );
    case "loading-script":
      return transpileBrowserScript(
        (await readFile(path.join(SCREENS_DIR, "loading-dots.ts"))).toString("utf8"),
      );
    case "icon":
      return readFavicon();
    case "fish-icon":
      return readFishIcon();
  }
}

export async function renderDashboardPage() {
  return (await readDashboardScreen("dashboard.view.html")).toString("utf8");
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

async function renderAuthTemplate(
  filename: string,
  replacements: Record<string, string>,
) {
  const [template, icon] = await Promise.all([
    readAuthScreen(filename),
    readFavicon(),
  ]);
  let html = template
    .toString("utf8")
    .replace(
      "{{FAVICON_HREF}}",
      `data:image/x-icon;base64,${icon.toString("base64")}`,
    );

  for (const [key, value] of Object.entries(replacements)) {
    html = html.replace(`{{${key}}}`, value);
  }
  return html;
}

export function renderAuthSuccessPage(dashboardUrl?: string) {
  const dashboardAction = dashboardUrl
    ? `<a class="primary-action" href="${escapeHtml(dashboardUrl)}">Abrir painel de pesca <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h13m-5-5 5 5-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></a>`
    : "";

  return renderAuthTemplate("auth.success.html", {
    DASHBOARD_ACTION: dashboardAction,
    NEXT_STEP: escapeHtml(
      dashboardUrl
        ? "A automação está iniciando. Abra o painel para acompanhar o envio e o próximo intervalo."
        : "Pode fechar esta aba e voltar ao terminal.",
    ),
    SIDE_TITLE: dashboardUrl ? "Abra o painel." : "Volte ao terminal.",
  });
}

export function renderAuthErrorPage(message: string) {
  return renderAuthTemplate("auth.error.html", {
    ERROR_MESSAGE: escapeHtml(message),
  });
}
