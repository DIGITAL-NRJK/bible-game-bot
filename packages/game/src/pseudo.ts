// Pseudo : 2 à 20 caractères, lettres, chiffres, espace, tiret. Renvoie null si refusé.
export function normaliserPseudo(saisie: string): string | null {
  const pseudo = saisie.normalize("NFC").trim().replace(/\s+/g, " ");
  return /^[\p{L}\p{N} _-]{2,20}$/u.test(pseudo) ? pseudo : null;
}
