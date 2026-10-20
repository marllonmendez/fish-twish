import { execFile } from "node:child_process";
import { timingSafeEqual } from "node:crypto";
import { createServer, type ServerResponse } from "node:http";

function openBrowser(url: string) {
  const { platform } = process;
  const [command, args] =
    platform === "win32"
      ? ["rundll32.exe", ["url.dll,FileProtocolHandler", url]]
      : [platform === "darwin" ? "open" : "xdg-open", [url]];

  execFile(command, args, (error) => {
    if (error) console.log("Não consegui abrir o navegador automaticamente; copie a URL acima e abra-a manualmente.");
  });
}

function safeEqual(a: string, b: string) {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  return bufferA.length === bufferB.length && timingSafeEqual(bufferA, bufferB);
}

function reply(response: ServerResponse, status: number, body: string, contentType = "text/plain") {
  response.writeHead(status, { "Content-Type": `${contentType}; charset=utf-8` }).end(body);
}

/** Sobe um servidor local temporário e resolve com o `code` devolvido pela Twitch. */
export function waitForOAuthCode(redirectUri: string, expectedState: string, authorizeUrl: string): Promise<string> {
  const callback = new URL(redirectUri);

  return new Promise((resolve, reject) => {
    const server = createServer((request, response) => {
      const url = new URL(request.url ?? "/", redirectUri);
      if (url.pathname !== callback.pathname) return reply(response, 404, "Not found");

      if (!safeEqual(url.searchParams.get("state") ?? "", expectedState)) {
        return reply(response, 400, "Estado OAuth inválido. Feche esta página e tente novamente.");
      }

      const finish = () => {
        server.close();
        server.closeAllConnections();
      };

      const code = url.searchParams.get("code");
      if (!code) {
        const reason = url.searchParams.get("error_description") ?? url.searchParams.get("error") ?? "código ausente";
        reply(response, 400, `Autorização não concluída: ${reason}.`);
        finish();
        return reject(new Error(`Autorização não concluída: ${reason}.`));
      }

      reply(response, 200, "<h1>Twitch autorizada!</h1><p>Pode fechar esta aba e voltar ao terminal.</p>", "text/html");
      finish();
      resolve(code);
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
