import { timingSafeEqual } from "node:crypto";
import { createServer, type ServerResponse } from "node:http";
import { openBrowser } from "../../browser.js";
import { loadAuthStyles, renderAuthErrorPage, renderAuthSuccessPage } from "../screen-renderer.js";

function safeEqual(a: string, b: string) {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  return bufferA.length === bufferB.length && timingSafeEqual(bufferA, bufferB);
}

function reply(response: ServerResponse, status: number, body: string, contentType = "text/plain") {
  response
    .writeHead(status, {
      "Content-Type": `${contentType}; charset=utf-8`,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      ...(contentType === "text/html"
        ? {
            "Content-Security-Policy":
              "default-src 'none'; style-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
          }
        : {}),
    })
    .end(body);
}

/** Sobe um servidor local temporário e resolve com o `code` devolvido pela Twitch. */
export type OAuthCallback = {
  code: string;
  succeed: () => Promise<void>;
  fail: (message: string) => Promise<void>;
};

export function waitForOAuthCode(
  redirectUri: string,
  expectedState: string,
  authorizeUrl: string,
  dashboardUrl?: string,
): Promise<OAuthCallback> {
  const callback = new URL(redirectUri);

  return new Promise((resolve, reject) => {
    let pendingResponse: ServerResponse | undefined;
    let finished = false;

    const finish = async (status: number, html: Promise<string>) => {
      if (!pendingResponse || finished) return;
      finished = true;
      const response = pendingResponse;
      try {
        reply(response, status, await html, "text/html");
      } catch (error) {
        reply(
          response,
          500,
          `Não foi possível renderizar a página local: ${String(error)}`,
        );
      } finally {
        server.close();
      }
    };

    const server = createServer((request, response) => {
      const url = new URL(request.url ?? "/", redirectUri);
      if (request.method === "GET" && url.pathname === "/theme.css") {
        void loadAuthStyles()
          .then((css) => reply(response, 200, css, "text/css"))
          .catch((error) => {
            console.error(`Falha ao carregar estilos da autorização: ${String(error)}`);
            reply(response, 500, "Unable to load authorization styles");
          });
        return;
      }
      if (url.pathname !== callback.pathname) return reply(response, 404, "Not found");

      if (!safeEqual(url.searchParams.get("state") ?? "", expectedState)) {
        return reply(response, 400, "Estado OAuth inválido. Feche esta página e tente novamente.");
      }

      const closeAfterError = () => {
        server.close();
      };

      const code = url.searchParams.get("code");
      if (!code) {
        const reason = url.searchParams.get("error_description") ?? url.searchParams.get("error") ?? "código ausente";
        reply(response, 400, `Autorização não concluída: ${reason}.`);
        closeAfterError();
        return reject(new Error(`Autorização não concluída: ${reason}.`));
      }

      if (pendingResponse) return reply(response, 409, "Autorização já está sendo processada.");

      pendingResponse = response;
      resolve({
        code,
        succeed: () => finish(200, renderAuthSuccessPage(dashboardUrl)),
        fail: (message) => finish(500, renderAuthErrorPage(message)),
      });
    });

    server.once("error", reject);
    server.listen(Number(callback.port || 80), callback.hostname, () => {
      console.log("Abra esta URL para autorizar o envio de mensagens na Twitch:\n");
      console.log(authorizeUrl);
      openBrowser(authorizeUrl);
      console.log(`Aguardando o retorno OAuth em ${redirectUri} ...`);
    });
  });
}
