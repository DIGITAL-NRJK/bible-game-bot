import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "better-auth/react";
import { anonymousClient } from "better-auth/client/plugins";

export const auth = createAuthClient({ plugins: [anonymousClient(), passkeyClient()] });

export async function api<T>(chemin: string, init?: RequestInit): Promise<T> {
  const reponse = await fetch(`/api${chemin}`, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  const corps = await reponse.json().catch(() => ({}));
  if (!reponse.ok) throw new Error((corps as { erreur?: string }).erreur ?? "Erreur inattendue.");
  return corps as T;
}
