import { execFile } from "node:child_process";

export function openBrowser(url: string) {
  const { platform } = process;
  const [command, args] =
    platform === "win32"
      ? ["rundll32.exe", ["url.dll,FileProtocolHandler", url]]
      : [platform === "darwin" ? "open" : "xdg-open", [url]];

  execFile(command, args, (error) => {
    if (error) console.log("Não consegui abrir o navegador automaticamente; copie a URL acima e abra-a manualmente.");
  });
}
