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

// Code de récupération personnel : 12 caractères (59 bits), hors de portée d'essais au hasard.
export const genererCodeRecuperation = () => (genererCode() + genererCode()).replace(/-/g, "").slice(0, 12).replace(/(.{4})(?=.)/g, "$1-");

export const normaliserCode = (saisie: string) => saisie.toUpperCase().replace(/[^A-Z0-9]/g, "");

export async function hacher(texte: string): Promise<string> {
  const empreinte = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texte));
  return [...new Uint8Array(empreinte)].map((o) => o.toString(16).padStart(2, "0")).join("");
}

// Chiffrement AES-GCM : une fuite de la base seule ne donne pas les liens.
async function cle(secret: string): Promise<CryptoKey> {
  const empreinte = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`invitations:${secret}`));
  return crypto.subtle.importKey("raw", empreinte, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function chiffrer(code: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const chiffre = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cle(secret), new TextEncoder().encode(code));
  return btoa(String.fromCharCode(...iv, ...new Uint8Array(chiffre)));
}

export async function dechiffrer(texte: string, secret: string): Promise<string | null> {
  try {
    const octets = Uint8Array.from(atob(texte), (c) => c.charCodeAt(0));
    const clair = await crypto.subtle.decrypt({ name: "AES-GCM", iv: octets.slice(0, 12) }, await cle(secret), octets.slice(12));
    return new TextDecoder().decode(clair);
  } catch {
    return null;
  }
}
