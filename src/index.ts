import { auth } from "./commands/auth.js";
import { dev } from "./commands/dev.js";
import { send } from "./commands/send.js";
import { errorMessage } from "./utils.js";

const commands: Record<string, () => Promise<void>> = {
  auth,
  send: async () => {
    await send();
  },
  dev,
};

try {
  const run = commands[process.argv[2] ?? ""];
  if (!run) throw new Error("Comando inválido. Use: npm run auth, npm run send ou npm run dev.");
  await run();
} catch (error) {
  console.error(errorMessage(error));
  process.exitCode = 1;
}
