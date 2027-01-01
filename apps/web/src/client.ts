import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "better-auth/react";
import { anonymousClient } from "better-auth/client/plugins";

export const auth = createAuthClient({ plugins: [anonymousClient(), passkeyClient()] });

export async function api<T>(chemin: string, init?: RequestInit): Promise<T> {
  const reponse = await fetch(`/api${chemin}`, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  const corps = await reponse.json().catch(() => ({}));
  if (!reponse.ok) {
    // « message » : la forme des refus venant de la connexion.
    const { erreur, message, code } = corps as { erreur?: string; message?: string; code?: string };
    throw Object.assign(new Error(erreur ?? message ?? "Erreur inattendue."), { code });
  }
  return corps as T;
}
