// Comparaison stricte des réponses tapées (même règle que reponses.js côté bot).
const ARTICLES = new Set(["le", "la", "les", "l", "un", "une"]);
const AMORCES = [["je", "pense", "que", "c", "est"], ["c", "est"], ["je", "dis"], ["reponse"]];

function mots(texte: string): string[] {
  return texte
    .normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/œ/g, "oe")
    .split(/[^a-z0-9]+/).filter(Boolean);
}
const sansArticles = (liste: string[]) => liste.filter((m) => !ARTICLES.has(m));
const sansAmorce = (liste: string[]) => {
  const amorce = AMORCES.find((a) => a.every((m, i) => liste[i] === m));
  return amorce ? liste.slice(amorce.length) : liste;
};

export function estBonneDevinette(texte: string, attendu: string): boolean {
  const donne = sansArticles(sansAmorce(mots(texte))).join(" ");
  return donne !== "" && donne === sansArticles(mots(attendu)).join(" ");
}

export function estBonneMemorisation(texte: string, motsAttendus: string, verset?: string): boolean {
  const donne = mots(texte);
  if (donne.length === 0) return false;
  const cle = (liste: string[]) => sansArticles(liste).sort().join(" ");
  if (cle(donne) === cle(mots(motsAttendus))) return true;
  return Boolean(verset) && donne.join(" ") === mots(verset!).join(" ");
}
