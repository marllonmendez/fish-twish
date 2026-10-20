import { randomBytes } from "node:crypto";
import { loadConfig } from "../config.js";
import { waitForOAuthCode } from "../oauth-server.js";
import { exchangeCode, saveTokens } from "../tokens.js";
import { errorMessage } from "../utils.js";

export async function auth() {
  const config = await loadConfig();
  const { clientId, redirectUri, scope, twitchIdUrl } = config;

  const callback = new URL(redirectUri);
  if (callback.protocol !== "http:" || callback.hostname !== "localhost") {
    throw new Error("TWITCH_REDIRECT_URI deve usar http://localhost para este utilitário local.");
  }

  const state = randomBytes(24).toString("hex");
  const authorizeUrl = new URL(`${twitchIdUrl}/authorize`);
  authorizeUrl.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope,
    state,
  }).toString();

  const code = await waitForOAuthCode(redirectUri, state, authorizeUrl.toString());

  try {
    const tokens = await exchangeCode(code, config);

    const granted = new Set(tokens.scope);
    const missingScopes = scope.split(/\s+/).filter((item) => !granted.has(item));
    if (missingScopes.length > 0) throw new Error(`O token não contém o escopo ${missingScopes.join(", ")}.`);

    await saveTokens(tokens);
    console.log("Autorização concluída. Tokens salvos em .twitch-tokens.json (arquivo ignorado pelo Git).");
  } catch (error) {
    throw new Error(`Falha ao trocar o código por token: ${errorMessage(error)}`);
  }
}
