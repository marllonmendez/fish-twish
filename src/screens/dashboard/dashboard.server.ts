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

export async function startDashboard(initialState: DashboardState): Promise<Dashboard> {
  return new Promise((resolve, reject) => {
    let state = initialState;
    const server: Server = createServer(async (request, response) => {
      if (request.method !== "GET") return respond(response, 405, "Method not allowed", "text/plain");
      const pathname = new URL(request.url ?? "/", "http://127.0.0.1").pathname;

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
      if (pathname === "/api/status") {
        return respond(response, 200, JSON.stringify(state), "application/json");
      }
      return respond(response, 404, "Not found", "text/plain");
    });

    server.once("error", reject);
    server.listen(DASHBOARD_PORT, DASHBOARD_HOST, () => {
      const address = server.address() as AddressInfo;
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
