import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "better-auth/react";
import { anonymousClient } from "better-auth/client/plugins";

export const auth = createAuthClient({ plugins: [anonymousClient(), passkeyClient()] });

export async function api<T>(chemin: string, init?: RequestInit): Promise<T> {
  const reponse = await fetch(`/api${chemin}`, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  const corps = await reponse.json().catch(() => ({}));
  if (!reponse.ok) {
    const { erreur, code } = corps as { erreur?: string; code?: string };
    throw Object.assign(new Error(erreur ?? "Erreur inattendue."), { code });
  }
  return corps as T;
}
