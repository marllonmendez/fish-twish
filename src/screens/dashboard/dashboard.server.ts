import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { AutomationState } from "../../automation.js";
import { loadDashboardAsset, renderDashboardPage } from "../screen-renderer.js";

export type DashboardState = AutomationState;

export type Dashboard = {
  url: string;
  update: (patch: Partial<DashboardState>) => void;
  close: () => Promise<void>;
};

const DASHBOARD_HOST = "localhost";
const DASHBOARD_PORT = 3000;
export const DASHBOARD_URL = `http://${DASHBOARD_HOST}:${DASHBOARD_PORT}/dashboard`;
const STATUS_LOG_LIMIT = 100;

function isLogContinuation(text: string) {
  return text.startsWith("⏱") || text.startsWith("⏸");
}

function redirect(serverResponse: import("node:http").ServerResponse, location: string) {
  serverResponse
    .writeHead(302, {
      Location: location,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    })
    .end();
}

function respond(
  serverResponse: import("node:http").ServerResponse,
  status: number,
  body: string | Buffer,
  contentType: string,
) {
  const isText = contentType.startsWith("text/") || contentType === "application/json";
  serverResponse
    .writeHead(status, {
      "Content-Type": isText ? `${contentType}; charset=utf-8` : contentType,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      ...(contentType === "text/html"
        ? {
          "Content-Security-Policy":
            "default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'",
        }
        : {}),
    })
    .end(body);
}

export async function startDashboard(
  initialState: DashboardState,
  sendNow: () => Promise<boolean>,
  port = DASHBOARD_PORT,
): Promise<Dashboard> {
  return new Promise((resolve, reject) => {
    let state = initialState;
    let expectedOrigin = new URL(DASHBOARD_URL).origin;
    const server: Server = createServer(async (request, response) => {
      const requestUrl = new URL(request.url ?? "/", "http://127.0.0.1");
      const pathname = requestUrl.pathname;

      if (request.method === "POST" && pathname === "/api/fish-now") {
        if (request.headers.origin !== expectedOrigin) {
          return respond(response, 403, JSON.stringify({ message: "Origem da solicitação inválida." }), "application/json");
        }
        try {
          const accepted = await sendNow();
          if (!accepted) {
            return respond(response, 409, JSON.stringify({ message: "Já há um envio em andamento ou a automação foi encerrada." }), "application/json");
          }
          return respond(response, 202, JSON.stringify({ accepted: true }), "application/json");
        } catch (error) {
          console.error(`Falha ao iniciar pesca manual: ${error instanceof Error ? error.message : error}`);
          return respond(response, 500, JSON.stringify({ message: "Não foi possível iniciar a pesca manual." }), "application/json");
        }
      }

      if (request.method !== "GET") return respond(response, 405, "Method not allowed", "text/plain");

      try {
        if (pathname === "/" || pathname === "/auth" || pathname === "/auth/") {
          return redirect(response, "/dashboard");
        }
        if (pathname === "/dashboard/") {
          return redirect(response, "/dashboard");
        }
        if (pathname === "/dashboard") {
          return respond(response, 200, await renderDashboardPage(), "text/html");
        }
        if (pathname === "/theme.css") {
          return respond(response, 200, await loadDashboardAsset("css"), "text/css");
        }
        if (pathname === "/dashboard.viewModel.js") {
          return respond(response, 200, await loadDashboardAsset("script"), "text/javascript");
        }
        if (pathname === "/loading-dots.js") {
          return respond(response, 200, await loadDashboardAsset("loading-script"), "text/javascript");
        }
        if (pathname === "/favicon.ico") {
          return respond(response, 200, await loadDashboardAsset("icon"), "image/x-icon");
        }
        if (pathname === "/icon.png") {
          return respond(response, 200, await loadDashboardAsset("fish-icon"), "image/png");
        }
      } catch (error) {
        console.error(`Falha ao carregar recurso do painel: ${error instanceof Error ? error.message : error}`);
        return respond(response, 500, "Unable to load dashboard asset", "text/plain");
      }
      if (pathname === "/api/logs") {
        const beforeIdValue = requestUrl.searchParams.get("beforeId");
        const limitValue = Number(requestUrl.searchParams.get("limit") ?? "100");
        const beforeId = Number(beforeIdValue);
        if (
          beforeIdValue === null ||
          !Number.isSafeInteger(beforeId) ||
          !Number.isSafeInteger(limitValue) ||
          limitValue < 1
        ) {
          return respond(response, 400, JSON.stringify({ message: "Cursor ou limite inválido." }), "application/json");
        }

        const olderLogs = state.logs.filter((entry) => entry.id < beforeId);
        const limit = Math.min(limitValue, 100);
        let startIndex = Math.max(0, olderLogs.length - limit);
        if (startIndex > 0 && isLogContinuation(olderLogs[startIndex].text)) startIndex--;
        const logs = olderLogs.slice(startIndex);
        return respond(
          response,
          200,
          JSON.stringify({ logs, hasMore: startIndex > 0 }),
          "application/json",
        );
      }
      if (pathname === "/api/status") {
        let startIndex = Math.max(0, state.logs.length - STATUS_LOG_LIMIT);
        if (startIndex > 0 && isLogContinuation(state.logs[startIndex].text)) startIndex--;
        return respond(
          response,
          200,
          JSON.stringify({ ...state, logs: state.logs.slice(startIndex) }),
          "application/json",
        );
      }
      return respond(response, 404, "Not found", "text/plain");
    });

    server.once("error", reject);
    server.listen(port, DASHBOARD_HOST, () => {
      const address = server.address() as AddressInfo;
      expectedOrigin = `http://${DASHBOARD_HOST}:${address.port}`;
      server.removeListener("error", reject);
      resolve({
        url: `http://${DASHBOARD_HOST}:${address.port}/dashboard`,
        update: (patch) => {
          state = { ...state, ...patch };
        },
        close: () =>
          new Promise<void>((closeResolve, closeReject) => {
            if (!server.listening) return closeResolve();
            server.close((error) => (error ? closeReject(error) : closeResolve()));
          }),
      });
    });
  });
}
