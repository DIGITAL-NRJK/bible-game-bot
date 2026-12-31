// Codes d'invitation : 10 caractères sans lettres ambiguës, stockés hachés.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function genererCode(): string {
  let code = "";
  const limite = 256 - (256 % ALPHABET.length); // évite de favoriser certaines lettres
  while (code.length < 10) {
    for (const octet of crypto.getRandomValues(new Uint8Array(16))) {
      if (octet < limite && code.length < 10) code += ALPHABET[octet % ALPHABET.length];
    }
  }
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

export const normaliserCode = (saisie: string) => saisie.toUpperCase().replace(/[^A-Z0-9]/g, "");

export async function hacher(texte: string): Promise<string> {
  const empreinte = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte));
  return [...new Uint8Array(empreinte)].map((o) => o.toString(16).padStart(2, "0")).join("");
}
