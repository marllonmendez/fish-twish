import { randomBytes } from "node:crypto";
import { loadConfig, type Config } from "../config.js";
import { waitForOAuthCode } from "../screens/auth/auth.server.js";
import { exchangeCode, saveTokens } from "../tokens.js";
import { errorMessage } from "../utils.js";

export async function auth(options: { config?: Config; dashboardUrl?: string } = {}) {
  const config = options.config ?? await loadConfig();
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

  const oauthCallback = await waitForOAuthCode(
    redirectUri,
    state,
    authorizeUrl.toString(),
    options.dashboardUrl,
  );

  try {
    const tokens = await exchangeCode(oauthCallback.code, config);

    const granted = new Set(tokens.scope);
    const missingScopes = scope.split(/\s+/).filter((item) => !granted.has(item));
    if (missingScopes.length > 0) throw new Error(`O token não contém o escopo ${missingScopes.join(", ")}.`);

    await saveTokens(tokens);
    await oauthCallback.succeed();
    console.log("Autorização concluída. Tokens salvos em .twitch-tokens.json (arquivo ignorado pelo Git).");
  } catch (error) {
    const message = `Falha ao concluir a autorização: ${errorMessage(error)}`;
    await oauthCallback.fail(message);
    throw new Error(message);
  }
}
